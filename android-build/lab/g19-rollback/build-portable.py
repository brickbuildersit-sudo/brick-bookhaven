import argparse, pathlib, subprocess, hashlib, os, sys, zipfile, re
p=argparse.ArgumentParser()
for key in ("source","output","jdk","android-jar","build-tools"):p.add_argument("--"+key,required=True)
a=p.parse_args()
root=pathlib.Path(__file__).resolve().parent
source,out,jdk,android,bt=map(lambda x:pathlib.Path(x).resolve(),(a.source,a.output,a.jdk,a.android_jar,a.build_tools))
assert not out.exists()
out.mkdir()
env=dict(os.environ,JAVA_HOME=str(jdk),PATH=str(jdk/"bin")+os.pathsep+os.environ["PATH"])
def tool(directory,name):
 for suffix in (".exe",".bat",""):
  f=directory/(name+suffix)
  if f.exists():return str(f)
 raise RuntimeError(name)
def run(*argv, capture=False):
 return subprocess.run([str(x) for x in argv],check=True,env=env,stdout=subprocess.PIPE if capture else None).stdout
def java(name):return tool(jdk/"bin",name)
def sdk(name):return tool(bt,name)
base=root.parent/"g19-packageinstaller"
# stage pinned git blob bytes, not autocrlf-mutated working copies.
prefix="android-build/src/org/brick/bookhaven/r13"
staging=out/"pinned-checkout"/prefix;staging.mkdir(parents=True)
for name in ("UpdateController","PrivateUpdateClient","UpdateReturnActivity","UpdateReturnPolicy","UpdateCompletionBus","UpdateFinishedReceiver","UpdateVault"):
 name+=".java";(staging/name).write_bytes(run("git","-C",source,"show","HEAD:"+prefix+"/"+name,capture=True))
key=out/"labrollback.p12"
run(java("keytool"),"-genkeypair","-storetype","PKCS12","-keystore",key,"-alias","synthetic","-storepass","synthetic-lab-only","-keypass","synthetic-lab-only","-dname","CN=Disposable G19 Rollback","-keyalg","RSA","-keysize","2048","-validity","10")
cert=hashlib.sha256(run(java("keytool"),"-exportcert","-storetype","PKCS12","-keystore",key,"-alias","synthetic","-storepass","synthetic-lab-only",capture=True)).hexdigest()
run(sys.executable,base/"stage.py",out/"pinned-checkout",out,cert)
run(sys.executable,root/"stage-rollback.py",base,out)
for impl in ("A","B"):
 d=out/impl;classes=d/"classes";dex=d/"dex";classes.mkdir();dex.mkdir()
 run(java("javac"),"-encoding","UTF-8","-source","8","-target","8","-classpath",android,"-d",classes,*sorted((d/"src").rglob("*.java")))
 run(java("jar"),"cf",d/"code.jar","-C",classes,".")
 run(sdk("d8"),"--min-api","26","--lib",android,"--output",dex,d/"code.jar")
def build(code,impl,assets=None):
 version=code-4960;name=f"G19-Rollback-v{version}"
 unsigned=out/(name+".unsigned.apk");aligned=out/(name+".aligned.apk");apk=out/(name+".apk")
 run(sdk("aapt2"),"link","-I",android,"--manifest",out/"AndroidManifest.xml","--min-sdk-version","26","--target-sdk-version","35","--version-code",str(code),"--version-name",f"0.0.{version}","-o",unsigned)
 # Explicit forward-slash ZIP paths on Windows (AAPT2 -A previously emitted backslashes).
 with zipfile.ZipFile(unsigned,"a",compression=zipfile.ZIP_DEFLATED) as z:
  z.write(out/impl/"dex/classes.dex","classes.dex")
  if assets:
   for f in sorted(assets.rglob("*")):
    if f.is_file():z.write(f,"assets/"+f.relative_to(assets).as_posix())
 run(sdk("zipalign"),"-f","-p","4",unsigned,aligned)
 run(sdk("apksigner"),"sign","--ks",key,"--ks-pass","pass:synthetic-lab-only","--out",apk,aligned)
 for label,cmd in (("signer",(sdk("apksigner"),"verify","--print-certs",apk)),("badging",(sdk("aapt2"),"dump","badging",apk)),("permissions",(sdk("aapt2"),"dump","permissions",apk))):
  (out/(name+"."+label+".txt")).write_bytes(run(*cmd,capture=True))
 run(sdk("zipalign"),"-c","-p","4",apk)
 return apk
next_apk=build(4963,"A")
for code,impl in ((4962,"B"),(4961,"A")):
 assets=out/f"asset-v{code-4960}";(assets/"fixtures").mkdir(parents=True)
 run(sys.executable,root/"link-next.py",next_apk,assets/"fixtures",code+1,f"0.0.{code+1-4960}",cert)
 next_apk=build(code,impl,assets)
run(sys.executable,root/"verify-chain.py",out,cert)
jvm=out/"jvm";jvm.mkdir();pkg=out/"src/org/brick/bookhaven/r13"
run(java("javac"),"-encoding","UTF-8","-d",jvm,pkg/"UpdateReturnPolicy.java",pkg/"UpdateCompletionBus.java",base/"tests/ReturnPolicyTest.java")
run(java("java"),"-cp",jvm,"org.brick.bookhaven.r13.ReturnPolicyTest")
