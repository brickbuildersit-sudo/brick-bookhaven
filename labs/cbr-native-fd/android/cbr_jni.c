#include <jni.h>
#include <unistd.h>
int cbr_spool_run(int fd,int sink,int fixture,int pipe_mode);
JNIEXPORT jint JNICALL Java_lab_bookhaven_cbr_CbrService_parse(JNIEnv *env,jclass cls,jint source,jint sink){
    (void)env;(void)cls;
    return cbr_spool_run(source,sink,0,1);
}
