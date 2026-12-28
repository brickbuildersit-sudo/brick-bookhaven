#define _POSIX_C_SOURCE 200809L
#include <archive.h>
#include <archive_entry.h>
#include <errno.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <strings.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

/* Isolated proof, not linked to the product. Caller owns exact verified
 * immutable source FD and an empty private staging directory FD. Only
 * generated ordinals are ever used as filenames; archive paths are metadata. */
enum { MAX_ENTRIES=1600, MAX_PAGES=1000, MAX_NAME=512, BLOCK=65536 };
#define MIB (1024LL*1024LL)
#define MAX_SOURCE (120*MIB)
#define MAX_ENTRY (22*MIB)
#define MAX_TOTAL (400*MIB)

struct scan {
    struct archive *reader;
    int spool;
    int all_fixture;
    int pipe_mode;
    unsigned entries, pages, selected;
    uint64_t expanded;
    char names[MAX_ENTRIES][MAX_NAME+1];
};

static int error(const char *stage) {
    fprintf(stderr,"CBR_REJECT %s\n",stage);
    return -1;
}

static int utf8(const unsigned char *p) {
    while (*p) {
        unsigned x=*p++;
        if (x<0x80) { if (x<0x20 || x==0x7f) return 0; continue; }
        unsigned n,cp,min;
        if (x>=0xc2&&x<=0xdf) {n=1;cp=x&31;min=0x80;}
        else if(x>=0xe0&&x<=0xef){n=2;cp=x&15;min=0x800;}
        else if(x>=0xf0&&x<=0xf4){n=3;cp=x&7;min=0x10000;}
        else return 0;
        for(unsigned j=0;j<n;j++){if((*p&0xc0)!=0x80)return 0;cp=(cp<<6)|(*p++&63);}
        if(cp<min||(cp>=0xd800&&cp<=0xdfff)||cp>0x10ffff)return 0;
    }
    return 1;
}

static int safe_name(const char *name) {
    if(!name||!*name||strlen(name)>MAX_NAME||*name=='/'||!utf8((const unsigned char*)name)||strchr(name,'\\')||strchr(name,':'))return 0;
    const char *start=name;
    while(*start){
        const char *end=strchr(start,'/');size_t n=end?(size_t)(end-start):strlen(start);
        if(!n||(n==1&&start[0]=='.')||(n==2&&start[0]=='.'&&start[1]=='.'))return 0;
        if(!end)break;
        start=end+1;
    }
    return 1;
}

static const char *basename_only(const char *name) {
    const char *p=strrchr(name,'/');return p?p+1:name;
}
static int visible_name(const char *name){
    for(const char *p=name;*p;){
        const char *end=strchr(p,'/');size_t n=end?(size_t)(end-p):strlen(p);
        if(*p=='.'||(n==8&&!strncmp(p,"__MACOSX",8)))return 0;
        if(!end)break;
        p=end+1;
    }
    return 1;
}
static int image_name(const char *name){
    const char *ext=strrchr(basename_only(name),'.');
    return visible_name(name)&&ext&&(!strcasecmp(ext,".png")||!strcasecmp(ext,".jpg")||!strcasecmp(ext,".jpeg")||!strcasecmp(ext,".webp"));
}
static int info_name(const char *name){
    return visible_name(name)&&!strcasecmp(basename_only(name),"ComicInfo.xml");
}
static int remember(struct scan *s,const char *name){
    if(s->entries>=MAX_ENTRIES||!safe_name(name))return error("entry name or count");
    for(unsigned i=0;i<s->entries;i++)if(!strcmp(s->names[i],name))return error("duplicate");
    strcpy(s->names[s->entries++],name);return 0;
}
static int write_all(int fd,const unsigned char *data,size_t size){
    while(size){
        size_t count=size>BLOCK?BLOCK:size;ssize_t n=write(fd,data,count);
        if(n<0&&errno==EINTR)continue;
        if(n<=0)return error("write");
        data+=n;size-=(size_t)n;
    }
    return 0;
}
static int wire_header(int fd,unsigned char role,const char *name,uint64_t len){
    size_t n=strlen(name);
    unsigned char header[]={1,role,(unsigned char)(n>>8),(unsigned char)n,
        (unsigned char)(len>>24),(unsigned char)(len>>16),(unsigned char)(len>>8),(unsigned char)len};
    return write_all(fd,header,sizeof header)||write_all(fd,(const unsigned char*)name,n)?-1:0;
}
static int wire_done(int fd,unsigned pages,unsigned selected){
    unsigned char header[]={255,(unsigned char)(pages>>8),(unsigned char)pages,
        (unsigned char)(selected>>8),(unsigned char)selected};
    return write_all(fd,header,sizeof header);
}
/* Read every archive record, including unselected predecessors. Never call
 * archive_read_data_skip: RAR5 solid history and checksum remain mandatory. */
static int drain(struct scan *s,uint64_t declared,int out){
    uint64_t total=0;
    for(;;){
        const void *data=NULL;size_t n=0;la_int64_t offset=0;
        int rc=archive_read_data_block(s->reader,&data,&n,&offset);
        if(rc==ARCHIVE_EOF)break;
        if(rc!=ARCHIVE_OK||offset<0||(uint64_t)offset!=total||n>declared-total||n>MAX_TOTAL-s->expanded)return error("data CRC offset or bounds");
        if(out>=0&&write_all(out,data,n)!=0)return -1;
        total+=n;s->expanded+=n;
    }
    return total==declared?0:error("truncated entry");
}
static int manifest_line(const char *output,const char *path,uint64_t bytes,const char *role){
    if(printf("%s\t%s\t%llu\t",output,role,(unsigned long long)bytes)<0)return -1;
    for(const unsigned char *p=(const unsigned char*)path;*p;p++)if(printf("%02x",*p)<0)return -1;
    return putchar('\n')<0?-1:0;
}
static int process_entry(struct scan *s,struct archive_entry *entry){
    const char *name=archive_entry_pathname_utf8(entry);
    if(!name)name=archive_entry_pathname(entry);
    if(remember(s,name)!=0)return -1;
    if(archive_entry_is_encrypted(entry)||archive_entry_symlink(entry)||archive_entry_hardlink(entry))return error("encrypted or linked");
    mode_t type=archive_entry_filetype(entry);
    if(type!=AE_IFREG&&type!=AE_IFDIR)return error("entry type");
    if(!archive_entry_size_is_set(entry))return error("unknown size");
    la_int64_t signed_size=archive_entry_size(entry);
    if(signed_size<0||(uint64_t)signed_size>MAX_ENTRY)return error("entry size");
    uint64_t len=(uint64_t)signed_size;
    if(type==AE_IFDIR&&len!=0)return error("directory size");
    int image=type==AE_IFREG&&image_name(name),info=type==AE_IFREG&&info_name(name);
    if(image&&(!len||++s->pages>MAX_PAGES))return error("page bounds");
    if(info&&len>65536)return error("metadata bounds");
    int select=(type==AE_IFREG&&((image||info)||s->all_fixture));
    int fd=-1;char output[32]={0};
    if(select&&s->pipe_mode){
        if(wire_header(s->spool,image?1:2,name,len)!=0)return -1;
        fd=s->spool;s->selected++;
    }else if(select){
        snprintf(output,sizeof output,"entry-%04u.bin",++s->selected);
        fd=openat(s->spool,output,O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW|O_CLOEXEC,0600);
        if(fd<0)return error("private spool");
    }
    int result=drain(s,len,fd);
    if(fd>=0&&!s->pipe_mode){if(result==0&&fsync(fd)!=0)result=error("spool sync");if(close(fd)!=0&&result==0)result=error("spool close");}
    if(result!=0)return result;
    if(select&&!s->pipe_mode&&manifest_line(output,name,len,image?"page":info?"metadata":"fixture")!=0)return error("manifest");
    return 0;
}
static int validate_fd(int fd,int dirfd,off_t *size,int pipe_mode){
    struct stat st,dir;
    if(fstat(fd,&st)!=0||!S_ISREG(st.st_mode)||st.st_size<7||st.st_size>MAX_SOURCE||fstat(dirfd,&dir)!=0||!(pipe_mode?S_ISFIFO(dir.st_mode):S_ISDIR(dir.st_mode)))return error("source descriptor");
    unsigned char magic[8]={0};ssize_t n=pread(fd,magic,sizeof magic,0);
    static const unsigned char prefix[]={0x52,0x61,0x72,0x21,0x1a,0x07};
    if(n<7||memcmp(magic,prefix,sizeof prefix)||(magic[6]!=0&&(n!=8||magic[6]!=1||magic[7]!=0)))return error("magic");
    if(lseek(fd,0,SEEK_SET)!=0)return error("seek");
    *size=st.st_size;return 0;
}
static int scan_archive(struct scan *s,int fd,off_t size){
    if(archive_read_support_filter_none(s->reader)!=ARCHIVE_OK||
       archive_read_support_format_rar(s->reader)!=ARCHIVE_OK||
       archive_read_support_format_rar5(s->reader)!=ARCHIVE_OK||
       archive_read_open_fd(s->reader,fd,BLOCK)!=ARCHIVE_OK)return error("reader setup");
    struct archive_entry *entry=NULL;
    for(;;){
        int rc=archive_read_next_header(s->reader,&entry);
        if(rc==ARCHIVE_EOF)break;
        if(rc!=ARCHIVE_OK)return error("header or unsupported archive");
        if(archive_filter_count(s->reader)!=1||archive_filter_code(s->reader,0)!=ARCHIVE_FILTER_NONE)return error("filter");
        if(process_entry(s,entry)!=0)return -1;
    }
    struct stat st;
    if(archive_read_has_encrypted_entries(s->reader)>0||fstat(fd,&st)!=0||st.st_size!=size||!s->entries||(!s->all_fixture&&!s->pages))return error("final authority or pages");
    if(archive_read_close(s->reader)!=ARCHIVE_OK||(!s->pipe_mode&&fsync(s->spool)!=0))return error("final close");
    return 0;
}
/* The isolated Android service receives two detached FDs, never a pathname.
 * The terminal marker is emitted only after full archive/CRC completion. */
int cbr_spool_run(int fd,int sink,int fixture,int pipe_mode){
    off_t size;
    int rc=-1;struct scan *s=NULL;
    if(fd>=3&&sink>=3&&fd!=sink&&validate_fd(fd,sink,&size,pipe_mode)==0){
        s=calloc(1,sizeof *s);
        if(s){
            s->reader=archive_read_new();s->spool=sink;s->all_fixture=fixture;s->pipe_mode=pipe_mode;
            rc=s->reader?scan_archive(s,fd,size):-1;
            if(s->reader&&archive_read_free(s->reader)!=ARCHIVE_OK)rc=-1;
            if(rc==0) {
                if(pipe_mode)rc=wire_done(sink,s->pages,s->selected);
                else if(printf("DONE\t%u\t%u\t%u\t%llu\n",s->entries,s->pages,s->selected,(unsigned long long)s->expanded)<0||fflush(stdout)!=0)rc=-1;
            }
        }
    }
    if(close(fd)!=0)rc=-1;
    if(close(sink)!=0)rc=-1;
    free(s);return rc==0?0:1;
}
#ifndef CBR_LIBRARY
int main(int argc,char **argv){
    if(argc!=4||(strcmp(argv[3],"comic")&&strcmp(argv[3],"fixture")&&strcmp(argv[3],"pipe")))return 2;
    char *e1,*e2;long n1=strtol(argv[1],&e1,10),n2=strtol(argv[2],&e2,10);
    if(*e1||*e2||n1<3||n2<3||n1>1024||n2>1024||n1==n2)return 2;
    return cbr_spool_run((int)n1,(int)n2,!strcmp(argv[3],"fixture"),!strcmp(argv[3],"pipe"));
}
#endif
