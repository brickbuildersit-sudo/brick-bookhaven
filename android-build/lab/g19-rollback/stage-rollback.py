import pathlib,shutil,sys
base,out=map(pathlib.Path,sys.argv[1:])
pkg='org.brick.bookhaven.updatelabrollback'
manifest=(base/'AndroidManifest.xml').read_text()
assert manifest.count('package="org.brick.bookhaven.updatelab"')==1
(out/'AndroidManifest.xml').write_text(manifest.replace('package="org.brick.bookhaven.updatelab"','package="'+pkg+'"').replace('BookHaven Update Lab','BookHaven Rollback Lab'))
source=out/'src';package=source/'org/brick/bookhaven/r13'
p=package/'PrivateUpdateClient.java';s=p.read_text()
assert s.count('PKG="org.brick.bookhaven.updatelab"')==1
p.write_text(s.replace('PKG="org.brick.bookhaven.updatelab"','PKG="'+pkg+'"'))
p=package/'MainActivity.java';s=p.read_text()
start=s.index('        if(version==4961){');end=s.index('    }\n    private void button(',start)
s=s[:start]+'''        TextView implementation=new TextView(this);implementation.setText("IMPLEMENTATION_A");column.addView(implementation);
        if(version<4963){
            button(column,"Stage correct",()->stage("correct",false));
            button(column,"Install verified update",updates::install);
        }else{
            TextView done=new TextView(this);done.setText("ROLLBACK_UI_READY");column.addView(done);
        }
'''+s[end:]
p.write_text(s)
for code in ('A','B'):
 dst=out/code/'src';shutil.copytree(source,dst)
 if code=='B':
  m=dst/'org/brick/bookhaven/r13/MainActivity.java';m.write_text(m.read_text().replace('IMPLEMENTATION_A','IMPLEMENTATION_B'))
