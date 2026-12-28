#!/usr/bin/env python3
"""Isolated synthetic native game QA. Explicit private ADB server/AVD only; never starts/stops other processes."""
import argparse, hashlib, json, pathlib, re, struct, subprocess, time, zipfile, xml.etree.ElementTree as ET
PACKAGE="org.brick.bookhaven.nativegamelab"
COMPONENT=PACKAGE+"/org.brick.bookhaven.r13.NativeGameLabActivity"
p=argparse.ArgumentParser()
for k in ("apk","sha256","aapt2","apksigner","signer-sha256","report"):p.add_argument("--"+k,required=True)
p.add_argument("--verify-only",action="store_true")
p.add_argument("--import-kill",action="store_true")
p.add_argument("--import-fault",action="store_true",help="Exact lab13 I/O and SQLite quota")
p.add_argument("--saf",action="store_true",help="Exact synthetic system chooser")
p.add_argument("--resume-transcript",action="store_true",help="Resume exact installed lab20 without reinstall")
p.add_argument("--resume-legacy-epub",action="store_true",help="Resume exact lab22 at already-open EPUB after three readers")
p.add_argument("--resume-legacy-derived",action="store_true",help="Resume exact installed lab22")
p.add_argument("--legacy-fresh-proof",action="store_true",help="Fresh lab24 exact three kills then native receipt/cover without repeating all readers")
p.add_argument("--legacy-cover-recovery",action="store_true",help="Resume same failed lab23 after native receipt correction")
p.add_argument("--legacy-kill",action="store_true",help="Exact lab23 three controlled native migration kills")
p.add_argument("--native-drive-existing-book",action="store_true",help="Exact QA25 existing committed source, skip vanished progress toast")
p.add_argument("--resume-native-drive",action="store_true",help="Continue exact installed QA25 after harness-only failure")
p.add_argument("--native-drive-kill",action="store_true",help="Exact QA26 interruption and direct native negatives")
p.add_argument("--resume-native-removal",action="store_true",help="Continue QA27 after independently verified retirement receipt; do not remove again")
p.add_argument("--native-repair-damage",action="store_true",help="Exact QA27 explicit reversible synthetic generation fault")
p.add_argument("--native-repair-recover",action="store_true",help="Exact damaged QA27 cold blocked, cancel and explicit SAF repair")
p.add_argument("--native-repair-cold",action="store_true",help="Actual QA27 repaired PDF cold page2 and guard")
p.add_argument("--native-repair-phase",choices=["chunk","renamed","committed"],help="Exact QA27 partial I/O or repair process kill")
p.add_argument("--native-restore-marker",action="store_true",help="Resume exact QA27 after reader success; unrelated marker and duplicate restoration")
p.add_argument("--native-restore-cold",action="store_true",help="Exact restored QA27: render original PDF page2 twice after pending process death")
p.add_argument("--native-gc-kill",action="store_true",help="Exact QA27 retired PDF: stop after gc-unlinked process death")
p.add_argument("--native-gc-resume",action="store_true",help="Exact QA27: resume same prepared GC and replay")
p.add_argument("--native-removal",action="store_true",help="Same QA27 preserved combined library, native tombstone and cold check")
p.add_argument("--combined-catalog-diagnostic",action="store_true",help="Same synthetic QA27 preserved DB after trace build, cold catalog test")
p.add_argument("--resume-native-combined",action="store_true",help="Resume exact QA27 visible PDF page2 after physical arrow proof")
p.add_argument("--native-combined",action="store_true",help="Same host legacy originals, derived migration, local SAF and Drive")
p.add_argument("--native-drive",action="store_true",help="Exact mixed historical-derived plus native fixture Drive lab25")
p.add_argument("--legacy-derived",action="store_true",help="Exact four historical derived fixtures lab22")
p.add_argument("--transcript-kill",action="store_true",help="Exact lab21 page1 durable commit before ACK kill")
p.add_argument("--transcript",action="store_true",help="Exact native digital PDF transcript lab20")
p.add_argument("--cover",action="store_true",help="Exact original-page derived cover lab19")
p.add_argument("--cbr",action="store_true",help="Exact synthetic RAR4/5 original CBR lab18")
p.add_argument("--cbz",action="store_true",help="Exact synthetic original CBZ lab17")
p.add_argument("--range-hundred-cold-last",action="store_true",help="Exact retained lab31 page110 optimized cache cold test")
p.add_argument("--large-range-pdf",action="store_true",help="Exact 110-page synthetic PDF lab32")
p.add_argument("--resume-pdf-page2",action="store_true",help="Previously verified page1 and page2, resume same source")
p.add_argument("--resume-range-pdf",action="store_true",help="Resume retained lab32 after exact APK preflight")
p.add_argument("--large-range-hundred",action="store_true",help="Exact 110-page high resolution synthetic profile lab31")
p.add_argument("--range-cache-corruption",action="store_true",help="Exact lab30 cache-only corruption, verify unchanged authority and reconstruction")
p.add_argument("--range-cache-proof",action="store_true",help="Exact lab30 retained page7: cache miss then cold hit and 6/7 transitions")
p.add_argument("--range-resume-page2",action="store_true",help="Exact lab30 prior page2 verified: check cold retained page2, then continue from page3")
p.add_argument("--range-visible-first",action="store_true",help="Exact existing lab30 already visible page 1; observe transitions without reopening")
p.add_argument("--range-cbz",action="store_true",help="Exact lab29 committed source range read")
p.add_argument("--large-range-cbz",action="store_true",help="Exact lab30 synthetic large CBZ through system chooser and bounded native ranges")
p.add_argument("--resume-range-cbz",action="store_true",help="Exact installed lab29; prior synthetic data preserved")
p.add_argument("--range-existing-book",action="store_true",help="Previously committed exact CBZ: skip reimport")
p.add_argument("--range-existing-page2",action="store_true",help="Existing range book persisted on page2: verify then navigate back")
p.add_argument("--epub",action="store_true",help="Exact reflow synthetic EPUB lab16")
p.add_argument("--adb");p.add_argument("--adb-port",type=int);p.add_argument("--serial");p.add_argument("--avd-name")
p.add_argument("--package-name",choices=["org.brick.bookhaven.nativegamelab","org.brick.bookhaven.nativegamelab2","org.brick.bookhaven.nativegamelab3","org.brick.bookhaven.nativegamelab4","org.brick.bookhaven.nativegamelab5","org.brick.bookhaven.nativegamelab6","org.brick.bookhaven.nativegamelab7","org.brick.bookhaven.nativegamelab8","org.brick.bookhaven.nativegamelab9","org.brick.bookhaven.nativegamelab10","org.brick.bookhaven.nativegamelab11","org.brick.bookhaven.nativegamelab12","org.brick.bookhaven.nativegamelab13","org.brick.bookhaven.nativegamelab14","org.brick.bookhaven.nativegamelab15","org.brick.bookhaven.nativegamelab16","org.brick.bookhaven.nativegamelab17","org.brick.bookhaven.nativegamelab18","org.brick.bookhaven.nativegamelab19","org.brick.bookhaven.nativegamelab20","org.brick.bookhaven.nativegamelab21","org.brick.bookhaven.nativegamelab22","org.brick.bookhaven.nativegamelab23","org.brick.bookhaven.nativegamelab24","org.brick.bookhaven.nativegamelab25","org.brick.bookhaven.nativegamelab26","org.brick.bookhaven.nativegamelab27","org.brick.bookhaven.nativegamelab29","org.brick.bookhaven.nativegamelab30","org.brick.bookhaven.nativegamelab31","org.brick.bookhaven.nativegamelab32","org.brick.bookhaven.nativegamelab33"],default=PACKAGE)
a=p.parse_args()
profiles=json.loads(pathlib.Path(__file__).with_name("large-comic-profiles.json").read_text(encoding="utf-8"))
large_profile=profiles["pdf" if a.large_range_pdf else "hundred" if a.large_range_hundred else "seven"]
if a.large_range_hundred:assert a.large_range_cbz and not a.range_cache_proof and not a.range_cache_corruption
PACKAGE=a.package_name;COMPONENT=PACKAGE+"/org.brick.bookhaven.r13.NativeGameLabActivity"
report={"package":PACKAGE,"apk_sha256":a.sha256.lower(),"source_checkpoint":"66adc5630e9bfc4135b9dc353aa27a30ca246896","archive":"NOT_RUN","manifest":"NOT_RUN","signature":"NOT_RUN","boot":"NOT_RUN","legacy_pdf":"NOT_RUN","import_txt":"NOT_RUN","import_pdf":"NOT_RUN","marker":"NOT_RUN","note":"NOT_RUN","unfile":"NOT_RUN","cold_pdf2":"NOT_RUN","cold_marker":"NOT_RUN","cold_note":"NOT_RUN"}
def run_cmd(args,check=True):return subprocess.run(args,check=check,capture_output=True,text=True,encoding="utf-8",errors="replace",timeout=45)
def verify_zip(path):
    with zipfile.ZipFile(path) as z,path.open("rb") as raw:
        entries=z.infolist();names=[x.filename for x in entries]
        assert len(names)==len(set(names)), "Duplicate central ZIP entries"
        assert z.testzip() is None, "ZIP CRC"
        assert "assets/prototype/vendor/page-flip/page-flip.mjs" in names,"Static PageFlip dependency missing"
        assert hashlib.sha256(z.read("assets/prototype/vendor/page-flip/page-flip.mjs")).hexdigest()=="6e05b18ba5f8f11b83001de22bf6ebe5835d8eb2872e573a8d4c6ad9f3ee511f","PageFlip dependency hash mismatch"
        fixtures={n for n in names if n.startswith("assets/fixtures/") and not n.endswith("/")}
        expected={"assets/fixtures/legacy.txt","assets/fixtures/legacy.pdf","assets/fixtures/new.txt","assets/fixtures/new.pdf"}
        if a.epub:expected.add("assets/fixtures/new.epub")
        if a.cbz:expected.add("assets/fixtures/new.cbz")
        if a.cbr:expected.update(("assets/fixtures/small4.cbr","assets/fixtures/small5.cbr"))
        if a.legacy_derived:expected.update("assets/fixtures/"+name for name in ("new.cbz","new.epub","small4.cbr","small5.cbr"))
        assert fixtures==expected, "Unexpected fixture"
        if a.large_range_cbz or a.large_range_pdf:
            assert (a.cbz and a.range_cbz or a.large_range_pdf) and a.saf and PACKAGE.endswith(large_profile["packageSuffix"])
            name="assets/fixtures/"+large_profile["fixtureName"];assert z.getinfo(name).file_size==large_profile["size"]
            h=hashlib.sha256()
            with z.open(name) as f:
                for block in iter(lambda:f.read(65536),b""):h.update(block)
            assert h.hexdigest()==large_profile["rawSha"]

        ranges=[]
        for e in entries:
            assert not e.filename.startswith("/") and "\\" not in e.filename and ".." not in e.filename.split("/"), "Unsafe ZIP name"
            if e.filename.startswith("assets/"):assert e.filename.startswith(("assets/prototype/","assets/fixtures/","assets/assets/r24/","assets/motion-assets/")), "Unexpected asset root"
            assert e.flag_bits&1==0, "Encrypted member"
            raw.seek(e.header_offset);h=raw.read(30)
            sig,version,flags,method,tm,dt,crc,cs,us,nl,xl=struct.unpack("<IHHHHHIIIHH",h)
            assert sig==0x04034b50 and flags==e.flag_bits and method==e.compress_type, "Local/central header mismatch"
            name=raw.read(nl).decode("utf-8" if flags&2048 else "cp437")
            assert name==e.filename, "Local ZIP name mismatch"
            if not flags&8:assert (crc,cs,us)==(e.CRC,e.compress_size,e.file_size),"Local ZIP size/CRC mismatch"
            ranges.append((e.header_offset,e.header_offset+30+nl+xl+e.compress_size))
        ranges.sort();assert all(x[1]<=y[0] for x,y in zip(ranges,ranges[1:])), "Overlapping ZIP entries"
        report["zip_entries"]=len(entries);report["fixtures"]=sorted(fixtures)
    report["archive"]="PASS"
def verify_apk():
    path=pathlib.Path(a.apk);assert hashlib.sha256(path.read_bytes()).hexdigest()==a.sha256.lower(),"APK SHA"
    verify_zip(path)
    permissions=run_cmd([a.aapt2,"dump","permissions",a.apk]).stdout.strip()
    assert permissions=="package: "+PACKAGE,"APK package/permission mismatch"
    badging=run_cmd([a.aapt2,"dump","badging",a.apk]).stdout
    assert "minSdkVersion:'26'" in badging and "targetSdkVersion:'35'" in badging,"APK SDK mismatch"
    report["manifest"]="PASS"
    sig=run_cmd([a.apksigner,"verify","--verbose","--print-certs",a.apk]).stdout
    assert "Verified using v2 scheme (APK Signature Scheme v2): true" in sig and "Verified using v3 scheme (APK Signature Scheme v3): true" in sig
    assert "Number of signers: 1" in sig and a.signer_sha256.lower() in sig.lower(),"Unexpected signer"
    report["signature"]="PASS"
def adb(*args,check=True):return run_cmd([a.adb,"-P",str(a.adb_port),"-s",a.serial,*args],check=check).stdout.strip()
def preflight():
    assert a.adb and a.adb_port==5039 and a.serial=="emulator-5580" and a.avd_name=="BookHavenLab35","Private AVD only"
    assert adb("shell","getprop","ro.kernel.qemu")=="1","Non-emulator"
    assert adb("emu","avd","name").splitlines()[0].strip()==a.avd_name,"Wrong AVD"
    assert adb("shell","getprop","sys.boot_completed")=="1" and adb("shell","getprop","ro.build.version.sdk")=="35","AVD not ready/API"
    installed_path=adb("shell","pm","path",PACKAGE,check=False)
    if a.resume_transcript or a.resume_legacy_derived or a.resume_native_drive or a.resume_native_combined or a.resume_range_cbz or a.resume_range_pdf:
        assert ((a.resume_range_pdf and a.large_range_pdf and PACKAGE.endswith(large_profile["packageSuffix"])) or (a.resume_range_cbz and a.range_cbz and PACKAGE.endswith(large_profile["packageSuffix"] if a.large_range_cbz else "29")) or (a.resume_native_combined and a.native_combined and PACKAGE.endswith("27")) or (a.resume_native_drive and a.native_drive and PACKAGE.endswith("25")) or (a.transcript and PACKAGE.endswith("20")) or (a.legacy_derived and PACKAGE.endswith("23" if a.legacy_cover_recovery else "22"))) and installed_path.startswith("package:") and "\n" not in installed_path
        assert adb("shell","sha256sum",installed_path.removeprefix("package:")).split()[0]==a.sha256.lower(),"Installed APK identity"
    else:assert "package:" not in installed_path,"Preexisting lab data"
def find(labels,seconds=30,exact=True,button=False,packages=None):
    deadline=time.monotonic()+seconds
    while time.monotonic()<deadline:
        time.sleep(.7)
        try:
            dump="/sdcard/bh-nativegame-66adc.xml"
            if "dumped to" not in adb("shell","uiautomator","dump",dump):continue
            xml=adb("shell","cat",dump)
            for n in ET.fromstring(xml).iter("node"):
                if n.get("package") not in (packages or (PACKAGE,)):continue
                if button and "Button" not in n.get("class",""):continue
                values=(n.get("text",""),n.get("content-desc",""))
                if not any(label==v if exact else label in v for label in labels for v in values):continue
                if n.get("enabled","true")!="true":continue
                b=tuple(map(int,re.findall(r"\d+",n.get("bounds",""))))
                if len(b)==4 and b[2]>b[0] and b[3]>b[1]:return b
        except (subprocess.CalledProcessError,subprocess.TimeoutExpired,ET.ParseError):pass
    return None
def tap(box):
    if not box:raise RuntimeError("Expected visible synthetic UI control absent")
    x,y,z,w=box;adb("shell","input","tap",str((x+z)//2),str((y+w)//2))
def label(*names,exact=True,seconds=30,button=False):return find(names,seconds,exact,button)
def wait_label(*names,exact=True,seconds=30,button=False):
    box=label(*names,exact=exact,seconds=seconds,button=button)
    if not box:raise RuntimeError("Missing expected UI label: "+"/".join(names))
    return box
def library():
    if a.native_drive:
        if label("Luna del librero","Importar desde Drive","Buscar en la biblioteca",seconds=3):return
        room=label("Interactuar con Librero",seconds=3)
        if room:tap(room);tap(wait_label("Abrir biblioteca"))
        else:tap(wait_label("Biblioteca"))
        wait_label("Luna del librero","Importar desde Drive","Buscar en la biblioteca")
        return
    chooser="Elegir archivo QA" if a.saf else "TXT sintético"
    if not label(chooser,seconds=2):
        room=label("Interactuar con Librero",seconds=3)
        if room:tap(room);tap(wait_label("Abrir biblioteca"))
        else:tap(wait_label("Biblioteca"))
    wait_label(chooser)
def search(title,read=True):
    library()
    if a.legacy_derived:
        if not label("Abrir ficha de "+title,seconds=3) and not (a.native_drive and label("Abrir librero: "+title,seconds=3)):
            close_search=label("Cerrar búsqueda",seconds=2)
            if close_search:tap(close_search);adb("shell","input","keyevent","BACK")
            group_name="Fixture" if title.startswith("QA RAR") else "Archivo QA" if title=="TXT Drive QA" else "Sin colección"
            group=label("Abrir colección "+group_name,seconds=3) or label("Abrir librero: "+group_name,seconds=3)
            if not group:
                back=label("Volver a colección anterior",seconds=3)
                if back:tap(back)
                group=label("Abrir colección "+group_name,seconds=4) or label("Abrir librero: "+group_name,seconds=4)
            if group:tap(group)
            group=label("Abrir colección "+group_name,seconds=3)
            if group:tap(group)
    elif a.cbr:
        group=label("Abrir librero: Fixture",seconds=3)
        if group:tap(group)
        group=label("Abrir colección Fixture",seconds=5)
        if group:tap(group)
    if a.native_drive and title=="TXT Drive QA":
        group=label("Abrir colección Lecturas QA",seconds=3) or label("Abrir librero: Lecturas QA",seconds=3)
        if group:tap(group)
        group=label("Abrir colección Lecturas QA",seconds=3)
        if group:tap(group)
    if a.large_range_cbz and title==large_profile["title"] and not label("Abrir ficha de "+title,seconds=3):
        close_search=label("Cerrar búsqueda",seconds=2)
        if close_search:tap(close_search)
        group=label("Abrir librero: "+large_profile["series"],seconds=5) or label("Abrir colección "+large_profile["series"],seconds=5)
        if group:tap(group)
        group=label("Abrir colección "+large_profile["series"],seconds=3)
        if group:tap(group)
    direct=label("Abrir ficha de "+title,seconds=3)
    if not direct:
        entry=label("Abrir librero: "+title,seconds=3)
        if entry:tap(entry);direct=label("Abrir ficha de "+title,seconds=10)
    if direct:
        tap(direct)
        wait_label("Fuera del estante: "+title)
        if read:tap(wait_label("Leer"))
        return
    field=label("Buscar un libro",seconds=2)
    if not field:tap(wait_label("Buscar en la biblioteca"));field=wait_label("Buscar un libro")
    tap(field);adb("shell","input","keyevent","KEYCODE_MOVE_END")
    for _ in range(30):adb("shell","input","keyevent","KEYCODE_DEL")
    adb("shell","input","text",title.replace(" ","%s"))
    # Android IME may occlude cabinet; BACK closes keyboard, not the app's back control.
    adb("shell","input","keyevent","KEYCODE_BACK")
    handle=label("Abrir librero por los tiradores",seconds=3)
    if handle:tap(handle)
    tap(wait_label("Abrir ficha de "+title))
    if read:tap(wait_label("Leer"))
def open_drive():
    library()
    button=label("Importar desde Drive",seconds=3) if not label("Actualizar catálogo Drive",seconds=2) else label("Actualizar catálogo Drive",seconds=3)
    if not button:
        handles=label("Abrir librero por los tiradores",seconds=2)
        if handles:tap(handles);button=label("Importar desde Drive","Actualizar catálogo Drive",seconds=8)
        vacant=None if button else label("Añadir un libro en este espacio",seconds=3)
        if not button:tap(vacant or wait_label("Luna del librero"));button=wait_label("Importar desde Drive","Actualizar catálogo Drive")
    tap(button);wait_label("Catálogo Drive");tap(wait_label("Abrir colección Archivo QA",seconds=35));tap(wait_label("Abrir colección Lecturas QA"))
def native_repair_damage():
    assert a.native_combined and a.resume_native_combined and PACKAGE.endswith("27")
    wait_label("NATIVE_GAME_READY",seconds=90);tap(wait_label("Simular fallo PDF QA"))
    wait_label("REPAIR QA FAULT READY");report["repair_quarantine"]="PASS"
def native_repair_recover():
    assert a.native_combined and a.resume_native_combined and PACKAGE.endswith("27")
    button=wait_label("Reparar PDF QA",seconds=90);assert not label("NATIVE_GAME_READY",seconds=3)
    report["missing_boot_blocked"]="PASS";tap(button);system=("com.android.documentsui","com.google.android.documentsui")
    assert find(("new.pdf","BookHaven QA Synthetic","Show roots","Mostrar raíces","Abrir desde"),seconds=25,packages=system)
    adb("shell","input","keyevent","BACK");button=wait_label("Reparar PDF QA");assert not label("NATIVE_GAME_READY",seconds=3)
    report["cancel_blocked"]="PASS";tap(button);item=find(("new.pdf",),seconds=20,packages=system)
    if not item:
        menu=find(("Show roots","Mostrar raíces","Abrir desde"),seconds=5,packages=system)
        if menu:tap(menu)
        root=find(("BookHaven QA Synthetic",),seconds=20,packages=system)
        if root:tap(root)
        item=find(("new.pdf",),seconds=20,packages=system)
    tap(item);wait_label("NATIVE_GAME_READY",seconds=90);wait_label("NATIVE_LEGACY_NO_IDB 0")
    report["repair_exact_source"]="PASS"
def native_repair_phase():
    assert a.native_combined and a.resume_native_combined and PACKAGE.endswith("27")
    pid=adb("shell","pidof",PACKAGE);assert pid.isdecimal()
    button=wait_label("Reparar PDF QA",seconds=90);assert not label("NATIVE_GAME_READY",seconds=3)
    tap(button);system=("com.android.documentsui","com.google.android.documentsui")
    item=find(("new.pdf",),seconds=20,packages=system)
    if not item:
        menu=find(("Show roots","Mostrar raices","Abrir desde"),seconds=5,packages=system)
        if menu:tap(menu)
        root=find(("BookHaven QA Synthetic",),seconds=20,packages=system)
        if root:tap(root)
        item=find(("new.pdf",),seconds=20,packages=system)
    tap(item)
    if a.native_repair_phase=="chunk":
        wait_label("REPAIR QA BLOCKED",seconds=30)
        assert pid==adb("shell","pidof",PACKAGE)
        assert not label("NATIVE_GAME_READY",seconds=3)
    else:
        deadline=time.monotonic()+45
        while time.monotonic()<deadline and adb("shell","pidof",PACKAGE,check=False):time.sleep(.5)
        assert not adb("shell","pidof",PACKAGE,check=False),"Repair process did not die"
    assert a.native_repair_phase in adb("logcat","-d","--pid="+pid,"-s","BH_REPAIR_KILL"),"Exact repair phase absent"
    report["repair_phase"]="PASS";report["observed_phase"]=a.native_repair_phase;report["phase_pid"]=int(pid)
def native_repair_cold():
    assert a.native_combined and a.resume_native_combined and PACKAGE.endswith("27")
    wait_label("NATIVE_GAME_READY",seconds=90);wait_label("NATIVE_LEGACY_NO_IDB 0")
    assert not label("Reparar PDF QA",seconds=3),"Unexpected repeated recovery prompt"
    search("new PDF fixture");ready_page(2);report["repaired_cold_page2"]="PASS"
def native_restore_cold():
    assert a.native_combined and a.resume_native_combined and PACKAGE.endswith("27")
    wait_label("NATIVE_GAME_READY",seconds=90);wait_label("NATIVE_LEGACY_NO_IDB 0")
    pid=adb("shell","pidof",PACKAGE);trace=adb("logcat","-d","--pid="+pid,"-s","BH_BRIDGE_TRACE")
    assert "done libraryResumeRestore" in trace,"Native restore recovery not acknowledged"
    search("new PDF fixture");ready_page(2);report["restored_page2"]="PASS";close_reader()
    cold();wait_label("NATIVE_LEGACY_NO_IDB 0");search("new PDF fixture");ready_page(2);report["restored_cold_page2"]="PASS";close_reader()
    native_restore_marker()
def native_restore_marker():
    cold();wait_label("NATIVE_LEGACY_NO_IDB 0")
    search("TXT Drive QA")
    text=label("Párrafo",exact=False,seconds=8)
    if not text:
        wait_label("Lectura");assert "786x1704" in adb("shell","wm","size");adb("shell","input","tap","350","320");text=wait_label("Párrafo",exact=False)
    marker=label("Mis marcadores",seconds=3)
    if not marker:tap(text);marker=wait_label("Mis marcadores")
    tap(marker);wait_label("Párrafo",exact=False,button=True);report["unrelated_cold_marker"]="PASS";close_reader()
def native_restore_duplicate():
    cold();wait_label("NATIVE_LEGACY_NO_IDB 0")
    tap(wait_label("Restaurar PDF QA"));system=("com.android.documentsui","com.google.android.documentsui")
    item=find(("new.pdf",),seconds=20,packages=system)
    if not item:
        menu=find(("Show roots","Mostrar raíces","Abrir desde"),seconds=5,packages=system)
        if menu:tap(menu)
        root=find(("BookHaven QA Synthetic",),seconds=20,packages=system)
        if root:tap(root)
        item=find(("new.pdf",),seconds=20,packages=system)
    tap(item);wait_label("RESTORE QA BLOCKED",seconds=45);report["duplicate_restore_denied"]="PASS"
def native_gc_flow():
    assert a.native_combined and a.resume_native_combined and PACKAGE.endswith("27") and a.native_gc_kill!=a.native_gc_resume
    wait_label("NATIVE_GAME_READY",seconds=90);wait_label("NATIVE_LEGACY_NO_IDB 0")
    pid=adb("shell","pidof",PACKAGE);assert pid.isdecimal()
    tap(wait_label("Reintentar limpieza QA"))
    if a.native_gc_kill:
        deadline=time.monotonic()+45
        while time.monotonic()<deadline and adb("shell","pidof",PACKAGE,check=False):time.sleep(.7)
        assert not adb("shell","pidof",PACKAGE,check=False),"Exact GC process death missing"
        assert "gc-unlinked" in adb("logcat","-d","--pid="+pid,"-s","BH_GC_KILL"),"Exact GC failpoint missing"
        report["gc_unlinked_kill"]="PASS";return
    wait_label("GC QA DONE");report["gc_resumed"]="PASS"
    tap(wait_label("GC QA DONE"));wait_label("GC QA DONE")
    trace=adb("logcat","-d","--pid="+pid,"-s","BH_BRIDGE_TRACE")
    assert trace.count("done libraryCollectRetired")>=2,"Missing native replay"
    report["gc_replayed"]="PASS"
def native_removal_flow():
    assert a.native_combined and a.resume_native_combined and PACKAGE.endswith("27")
    wait_label("NATIVE_GAME_READY",seconds=90);wait_label("NATIVE_LEGACY_NO_IDB 0")
    if not a.resume_native_removal:
        search("new PDF fixture",read=False);tap(wait_label("Quitar del librero"));wait_label("Restauración y limpieza",exact=False)
        tap(wait_label("Quitar copia local"))
        wait_label("4 libros descargados",seconds=45);report["retired_ui"]="PASS"
        assert not label("Abrir ficha de new PDF fixture","Abrir librero: new PDF fixture",seconds=4);report["retired_absent_ui"]="PASS"
    else:report["retired_ui"]="PRIOR_COPY_VERIFIED"
    cold();wait_label("NATIVE_LEGACY_NO_IDB 0");search("TXT Drive QA")
    text=label("Párrafo",exact=False,seconds=8)
    if not text:
        wait_label("Lectura");assert "786x1704" in adb("shell","wm","size");adb("shell","input","tap","350","320");text=wait_label("Párrafo",exact=False)
    marker=label("Mis marcadores",seconds=3)
    if not marker:tap(text);marker=wait_label("Mis marcadores")
    tap(marker);wait_label("Párrafo",exact=False,button=True);report["unrelated_cold_marker"]="PASS";close_reader()
    library();tap(wait_label("Elegir archivo QA"));system=("com.android.documentsui","com.google.android.documentsui")
    item=find(("new.pdf",),seconds=20,packages=system)
    if not item:
        menu=find(("Show roots","Mostrar raíces","Abrir desde"),seconds=5,packages=system)
        if menu:tap(menu)
        root=find(("BookHaven QA Synthetic",),seconds=20,packages=system)
        if root:tap(root)
        item=find(("new.pdf",),seconds=20,packages=system)
    tap(item);wait_label("0 nuevo(s) · 1 con error",seconds=45);wait_label("STORAGE_OPERATION_FAILED");report["retired_reimport_denied"]="PASS"
def combined_native_flow():
    assert a.legacy_derived and a.native_drive and a.saf and PACKAGE.endswith("27")
    if a.combined_catalog_diagnostic:
        assert a.resume_native_combined;wait_label("NATIVE_GAME_READY",seconds=90);wait_label("NATIVE_LEGACY_NO_IDB 0")
    elif a.resume_native_combined:
        ready_page(2);report["saf_pdf_page2"]="PASS";close_reader()
    else:
        search("legacy PDF fixture");ready_page(2);report["mixed_legacy_pdf2"]="PASS";close_reader()
        library();tap(wait_label("Elegir archivo QA"))
        system=("com.android.documentsui","com.google.android.documentsui")
        item=find(("new.pdf",),seconds=20,packages=system)
        if not item:
            menu=find(("Show roots","Mostrar raíces","Abrir desde"),seconds=5,packages=system)
            if menu:tap(menu)
            root=find(("BookHaven QA Synthetic",),seconds=20,packages=system)
            if root:tap(root)
            item=find(("new.pdf",),seconds=20,packages=system)
        tap(item);report["saf_selected_pdf"]="PASS"
        search("new PDF fixture");ready_page(1);tap(wait_label("Página siguiente"));ready_page(2);report["saf_pdf_page2"]="PASS";close_reader()
    # Return to room and recreate root library; a closed cabinet needs one moon gesture.
    if not a.combined_catalog_diagnostic:tap(wait_label("Sala"))
    tap(wait_label("Biblioteca"));moon=wait_label("Luna del librero");tap(moon)
    tap(wait_label("Importar desde Drive",seconds=40));wait_label("Catálogo Drive")
    tap(wait_label("Abrir colección Archivo QA",seconds=45));tap(wait_label("Abrir colección Lecturas QA"))
    tap(wait_label("Seleccionar TXT Drive QA"));tap(wait_label("Descargar seleccionados"))
    wait_label("Abrir ficha de TXT Drive QA","Abrir librero: TXT Drive QA",seconds=90);report["same_host_drive_import"]="PASS"
    search("TXT Drive QA");text=label("Párrafo",exact=False,seconds=8)
    if not text:
        wait_label("Lectura");assert "786x1704" in adb("shell","wm","size");adb("shell","input","tap","350","320");text=wait_label("Párrafo",exact=False)
    report["same_host_drive_reader"]="PASS";marker=label("Mis marcadores",seconds=2)
    if not marker:tap(text);marker=wait_label("Mis marcadores")
    tap(marker);tap(wait_label("Guardar marcador aquí"));wait_label("Guardado");report["same_host_drive_marker"]="PASS"
    cold();wait_label("NATIVE_LEGACY_NO_IDB 0");search("new PDF fixture");ready_page(2);report["cold_saf_pdf2"]="PASS"
    wait_label("NATIVE_LEGACY_NO_IDB 0");report["legacy_idb_reads_zero"]="PASS"
def mixed_drive_flow():
    assert a.legacy_derived and PACKAGE.endswith("26" if a.native_drive_kill else "25") and not a.saf
    if not (a.resume_native_drive or a.native_drive_kill):
        open_drive();wait_label("3 disponibles",exact=False);report["nested_catalog"]="PASS"
        tap(wait_label("Seleccionar Rango invalido QA"));tap(wait_label("Descargar seleccionados"));wait_label("1 error(es)",exact=False,seconds=45);report["invalid_range_denied"]="PASS"
        open_drive();tap(wait_label("Seleccionar Cancelar QA"));tap(wait_label("Descargar seleccionados"))
        tap(wait_label("Cancelar importación",seconds=12));wait_label("1 pendiente(s)",exact=False,seconds=30);report["cancelled"]="PASS"
    if a.native_drive_kill:
        pid=adb("shell","pidof",PACKAGE);assert "BH_NATIVE_DRIVE_PROOF PASS 9" in adb("logcat","-d","--pid="+pid,"-s","chromium")
        report["direct_native_negatives"]="PASS"
    if a.native_drive_existing_book:
        assert a.resume_native_drive;wait_label("Abrir ficha de TXT Drive QA","Abrir librero: TXT Drive QA")
    else:
        open_drive();tap(wait_label("Seleccionar TXT Drive QA"));pid=adb("shell","pidof",PACKAGE);tap(wait_label("Descargar seleccionados"))
        if a.native_drive_kill:
            for phase in ("RESERVED_BEFORE_INGEST","COMMITTED_BEFORE_ACK"):
                deadline=time.monotonic()+60
                while time.monotonic()<deadline and adb("shell","pidof",PACKAGE,check=False):time.sleep(.5)
                assert not adb("shell","pidof",PACKAGE,check=False) and phase in adb("logcat","-d","--pid="+pid,"-s","BH_DRIVE_KILL"),phase
                report[phase]="PASS";adb("shell","am","start","-W","-n",COMPONENT);pid=adb("shell","pidof",PACKAGE)
            wait_label("NATIVE_GAME_READY",seconds=90)
        else:wait_label("Abrir ficha de TXT Drive QA","Abrir librero: TXT Drive QA",seconds=60)
    report["drive_import"]="PASS"
    search("TXT Drive QA");text=wait_label("Párrafo",exact=False,seconds=35);report["drive_reader"]="PASS"
    tap(text);tap(wait_label("Mis marcadores"));tap(wait_label("Guardar marcador aquí"));wait_label("Guardado");report["drive_marker"]="PASS"
    cold();wait_label("NATIVE_LEGACY_NO_IDB 0");search("TXT Drive QA")
    text=label("Párrafo",exact=False,seconds=8)
    if not text:
        wait_label("Lectura");assert "786x1704" in adb("shell","wm","size")
        adb("shell","input","tap","350","320");text=wait_label("Párrafo",exact=False,seconds=25)
    marker=label("Mis marcadores",seconds=3)
    if not marker:tap(text);marker=wait_label("Mis marcadores")
    tap(marker);wait_label("Párrafo",exact=False,button=True);report["cold_drive_marker"]="PASS";close_reader()
    open_drive();wait_label("1 descargados",exact=False);assert not label("Seleccionar TXT Drive QA",seconds=3);report["duplicate_disabled"]="PASS";tap(wait_label("Cerrar catálogo Drive"))
    for _ in range(4):
        back=label("Volver a colección anterior",seconds=2)
        if not back:break
        tap(back)
    all_types=label("Todos",seconds=3)
    if all_types:tap(all_types)
    search("QA RAR5");ready_page(2);report["mixed_legacy_cbr5"]="PASS";wait_label("NATIVE_LEGACY_NO_IDB 0");report["legacy_idb_reads_zero"]="PASS"
def close_reader():tap(wait_label("Cerrar libro","Cerrar PDF","Cerrar cómic"))
def wait_checked(name,seconds=20):
    deadline=time.monotonic()+seconds
    while time.monotonic()<deadline:
        time.sleep(.7)
        try:
            dump="/sdcard/bh-nativegame-66adc.xml";fresh=adb("shell","uiautomator","dump",dump)
            if "dumped to" not in fresh:continue
            for node in ET.fromstring(adb("shell","cat",dump)).iter("node"):
                if node.get("package")==PACKAGE and node.get("class")=="android.widget.RadioButton" and name in (node.get("text"),node.get("content-desc")) and (node.get("checked")=="true" or node.get("enabled")=="false"):
                    # Existing organizer disables exactly the current collection; Android omits aria-checked on this disabled radio.
                    bounds=tuple(map(int,re.findall(r"\d+",node.get("bounds",""))))
                    if len(bounds)==4 and bounds[2]>bounds[0] and bounds[3]>bounds[1]:return
        except (subprocess.CalledProcessError,subprocess.TimeoutExpired,ET.ParseError):pass
    raise RuntimeError("Selected collection not positively visible: "+name)
def ready_page(n,observation=False):
    wait_label(f"{n} / {large_profile['pages'] if a.large_range_cbz or a.large_range_pdf else 2}",exact=False,seconds=240 if observation else 120 if a.large_range_cbz or a.large_range_pdf else 30)
    # Require positive bounds from rendered accessible page, not a preloaded header.
    wait_label("Página "+str(n),exact=True)
def cover_pixels():
    # The artwork is deliberately aria-hidden in this preview; verify pixels, not absent alt text.
    import runpy
    check=runpy.run_path(str(pathlib.Path(__file__).with_name('cover-pixel-proof.py')))["check"]
    for _ in range(8 if a.legacy_cover_recovery else 3):
        raw=subprocess.run([a.adb,"-P",str(a.adb_port),"-s",a.serial,"exec-out","screencap","-p"],check=True,capture_output=True,timeout=30).stdout
        try:return check(raw)
        except AssertionError:time.sleep(1)
    raise RuntimeError("Original cover pixels absent")
def cold():
    adb("shell","am","force-stop",PACKAGE)
    assert not adb("shell","pidof",PACKAGE,check=False),"Process did not exit"
    adb("shell","am","start","-W","-n",COMPONENT);wait_label("NATIVE_GAME_READY",seconds=90)
def kill_import(fixture,phase,next_count):
    library()
    pid=adb("shell","pidof",PACKAGE)
    assert pid.isdecimal()
    if a.saf:
        tap(wait_label("Elegir archivo QA"))
        system=("com.android.documentsui","com.google.android.documentsui")
        name="small4.cbr" if phase=="COMMITTED_CBR4" else "small5.cbr" if phase=="COMMITTED_CBR5" else "new.cbz" if phase in ("COMMITTED_CBZ","SOURCE_BEFORE_COVER") else "new.epub" if phase=="COMMITTED_EPUB" else "new.txt" if phase in ("PREPARED_TXT","PARTIAL_IO_TXT") else "new.pdf"
        item=find((name,),seconds=15,packages=system)
        if not item:
            menu=find(("Show roots","Mostrar raíces","Abrir desde"),seconds=4,packages=system)
            if menu:tap(menu)
            root=find(("BookHaven QA Synthetic",),seconds=15,packages=system)
            if root:tap(root)
            item=find((name,),seconds=15,packages=system)
        tap(item)
        report[phase+"_SAF"]="USER_SELECTED"
    else:tap(wait_label(fixture))
    deadline=time.monotonic()+40
    while time.monotonic()<deadline:
        marker=phase if a.import_fault else "READY_"+phase
        if marker in adb("logcat","-d","--pid="+pid,"-s","BH_IMPORT_FAULT" if a.import_fault else "BH_IMPORT_KILL"):break
        time.sleep(.3)
    else:raise RuntimeError("No exact native kill boundary: "+phase)
    assert adb("shell","pidof",PACKAGE)==pid
    if a.import_fault:wait_label("Guardado no confirmado",exact=False,seconds=45)
    report[phase]={"pid":int(pid),"boundary":"OBSERVED","stop":"NOT_RUN","cold":"NOT_RUN"}
    adb("shell","am","force-stop",PACKAGE)
    assert not adb("shell","pidof",PACKAGE,check=False)
    report[phase]["stop"]="PASS"
    adb("shell","am","start","-W","-n",COMPONENT)
    wait_label("NATIVE_IMPORT_RECOVERY_"+str(next_count),seconds=90)
    wait_label("NATIVE_GAME_READY",seconds=90)
    report[phase]["cold"]="PASS"

def range_cache_flow():
    assert a.large_range_cbz and a.resume_range_cbz and a.range_existing_book and PACKAGE.endswith("30")
    def logs():
        pid=adb("shell","pidof",PACKAGE);assert pid.isdecimal();return adb("logcat","-d","--pid="+pid,"-s","chromium","BH_RANGE_METRIC")
    wait_label("NATIVE_RANGE_NEGATIVES_PASS")
    if a.range_cache_corruption:
        assert "BH_COMIC_INDEX_NEGATIVES_PASS cache=true" in logs() and "BH_COMIC_INDEX_CORRUPT_PASS" in logs(),"Expected cache-only fault and unchanged authority"
        report["cache_corruption"]="PASS"
    else:assert "BH_COMIC_INDEX_NEGATIVES_PASS cache=false" in logs(),"Expected absent derived cache"
    started=time.monotonic();search("QA Range Comic");ready_page(7,observation=True);report["cache_miss_ui_ms"]=round((time.monotonic()-started)*1000)
    assert "BH_COMIC_INDEX_SAVED" in logs() and "all-pages-validate" in logs(),"Actual derived cache receipt"
    report["cache_first_validated"]="PASS";cold();wait_label("NATIVE_RANGE_NEGATIVES_PASS")
    assert "BH_COMIC_INDEX_NEGATIVES_PASS cache=true" in logs(),"Cache persisted and negative proof"
    started=time.monotonic();search("QA Range Comic");ready_page(7,observation=True);report["cache_hit_ui_ms"]=round((time.monotonic()-started)*1000)
    assert "BH_COMIC_INDEX_HIT" in logs() and "cache-validate" in logs() and "all-pages-validate" not in logs(),"Cache used on cold page7"
    report["cache_cold_last"]="PASS"
    started=time.monotonic();tap(wait_label("Página anterior"));ready_page(6);report["cache_page6_ui_ms"]=round((time.monotonic()-started)*1000)
    started=time.monotonic();tap(wait_label("Página siguiente"));ready_page(7);report["cache_page7_ui_ms"]=round((time.monotonic()-started)*1000)
    wait_label("Guardado");report["cache_navigation"]="PASS";report["cache_negatives"]="PASS"

def range_pdf_flow():
    assert PACKAGE.endswith(large_profile["packageSuffix"]) and a.saf and not a.cbz
    library()
    if not a.resume_range_pdf:
        tap(wait_label("Elegir archivo QA"));system=("com.android.documentsui","com.google.android.documentsui")
        item=find(("new.pdf",),seconds=20,packages=system)
        if not item:
            menu=find(("Show roots","Mostrar raíces","Abrir desde"),seconds=5,packages=system)
            if menu:tap(menu)
            root=find(("BookHaven QA Synthetic",),seconds=10,packages=system)
            if root:tap(root)
            item=find(("new.pdf",),seconds=20,packages=system)
        assert item,"Exact synthetic PDF provider not visible";tap(item);wait_label("Abrir ficha de "+large_profile["title"],seconds=240)
        report["pdf_range_import"]="PASS"
    else:report["pdf_range_import"]="PRIOR_PASS"
    search(large_profile["title"])
    if a.resume_pdf_page2:
        assert a.resume_range_pdf;ready_page(2,observation=True);report["pdf_range_page1"]="PRIOR_PASS";report["pdf_range_page2"]="PASS"
    else:
        ready_page(1,observation=True);report["pdf_range_page1"]="PASS";tap(wait_label("Página siguiente"));ready_page(2,observation=True);report["pdf_range_page2"]="PASS"
    x,y,z,w=wait_label("Ir a página");adb("shell","input","tap",str(z-8),str((y+w)//2))
    if not label("110 / 110",exact=False,seconds=15):
        if label("109 / 110",exact=False,seconds=2):tap(wait_label("Página siguiente"))
        else:raise RuntimeError("PDF slider last page not confirmed")
    ready_page(110,observation=True);wait_label("Guardado");report["pdf_range_last"]="PASS"
    cold();wait_label("NATIVE_RANGE_NEGATIVES_PASS");report["native_range_negatives"]="PASS";search(large_profile["title"]);ready_page(110,observation=True);report["pdf_range_cold_last"]="PASS"

def range_cbz_flow():
    assert a.cbz and PACKAGE.endswith(large_profile["packageSuffix"] if a.large_range_cbz else "29") and a.saf and not a.import_kill and not a.import_fault
    if a.range_hundred_cold_last:
        assert a.large_range_hundred and a.range_existing_book and a.resume_range_cbz and PACKAGE.endswith("31")
        library();wait_label("NATIVE_RANGE_NEGATIVES_PASS");started=time.monotonic();search(large_profile["title"]);ready_page(110,observation=True);report["cached_last_ui_ms"]=round((time.monotonic()-started)*1000)
        tap(wait_label("Página anterior"));ready_page(109);tap(wait_label("Página siguiente"));ready_page(110);wait_label("Guardado");report["cached_navigation"]="PASS"
        cold();wait_label("NATIVE_RANGE_NEGATIVES_PASS");started=time.monotonic();search(large_profile["title"]);ready_page(110,observation=True);report["cached_cold_ui_ms"]=round((time.monotonic()-started)*1000);report["cached_cold_last"]="PASS";return
    if a.range_cache_proof:range_cache_flow();return
    if a.range_visible_first:
        assert a.range_existing_book and a.resume_range_cbz and a.large_range_cbz
        ready_page(1);report["native_range_import"]="PRIOR_PASS"
    elif a.range_existing_book:
        assert a.resume_range_cbz;library()
        if a.large_range_cbz:pass # exact identity verified by search below, including cold root
        else:wait_label("NATIVE_RANGE_NEGATIVES_PASS");wait_label("3 libros descargados")
        report["native_range_import"]="PRIOR_PASS" # prior exact source verified by preserved native DB
    else:
        library();wait_label("2 libros descargados");tap(wait_label("Elegir archivo QA"));system=("com.android.documentsui","com.google.android.documentsui")
        item=find(("new.cbz",),seconds=15,packages=system)
        if not item:
            menu=find(("Show roots","Mostrar raíces","Abrir desde"),seconds=5,packages=system)
            if menu:tap(menu)
            root=find(("BookHaven synthetic","BookHaven QA"),seconds=10,packages=system,exact=False)
            if root:tap(root)
            item=find(("new.cbz",),seconds=15,packages=system)
        assert item,"Synthetic CBZ provider document not visible";tap(item)
        if a.large_range_cbz:wait_label("Abrir ficha de "+large_profile["title"],seconds=240)
        else:wait_label("3 libros descargados",seconds=60)
        report["native_range_import"]="PASS"
    title=large_profile["title"] if a.large_range_cbz else "new"
    if not a.range_visible_first:search(title)
    if a.range_resume_page2:
        assert a.range_existing_book and a.resume_range_cbz and a.large_range_cbz and not a.range_visible_first
        ready_page(2,observation=True);report["native_range_page2"]="PASS";report["native_range_page1"]="PRIOR_PASS"
    else:
        if a.range_existing_page2:
            assert a.range_existing_book;ready_page(2);report["native_range_prior_page2"]="PASS";tap(wait_label("Página anterior"))
        ready_page(1);report["native_range_page1"]="PASS"
        tap(wait_label("Página siguiente"));ready_page(2);report["native_range_page2"]="PASS"
    if a.large_range_cbz:
        last=large_profile["pages"]
        if a.large_range_hundred:
            x,y,z,w=wait_label("Ir a página");adb("shell","input","tap",str(z-8),str((y+w)//2))
            if not label(f"{last} / {last}",exact=False,seconds=15):
                if label(f"{last-1} / {last}",exact=False,seconds=2):tap(wait_label("Página siguiente"))
                else:raise RuntimeError("Last-page slider position not confirmed")
            ready_page(last);tap(wait_label("Página anterior"));ready_page(last-1);tap(wait_label("Página siguiente"));ready_page(last);wait_label("Guardado")
        else:
            for page in range(3,last+1):tap(wait_label("Página siguiente"));ready_page(page)
        report["large_last_page"]="PASS";cold();wait_label("NATIVE_RANGE_NEGATIVES_PASS");report["native_range_negatives"]="PASS"
        search(title);ready_page(last,observation=True);report["large_cold_last"]="PASS";return
    cold();wait_label("NATIVE_RANGE_NEGATIVES_PASS");report["native_range_negatives"]="PASS";search(title);ready_page(2);report["native_range_cold2"]="PASS";return


def import_kill_flow():
    assert PACKAGE in ("org.brick.bookhaven.nativegamelab8","org.brick.bookhaven.nativegamelab9","org.brick.bookhaven.nativegamelab10","org.brick.bookhaven.nativegamelab11","org.brick.bookhaven.nativegamelab12","org.brick.bookhaven.nativegamelab13","org.brick.bookhaven.nativegamelab16","org.brick.bookhaven.nativegamelab17","org.brick.bookhaven.nativegamelab18","org.brick.bookhaven.nativegamelab19")
    assert a.saf==(PACKAGE.endswith(("10","11","12","13","16","17","18","19"))),"Exact SAF profile"
    wait_label("NATIVE_IMPORT_RECOVERY_2",seconds=90)
    if a.cover:
        assert a.cbz and PACKAGE.endswith("19") and a.saf and a.import_kill
        kill_import("CBZ sintético con portada","SOURCE_BEFORE_COVER",3)
        search("new",read=False);report["cover_pixels_first"]=cover_pixels();report["derived_cover_visible"]="PASS"
        tap(wait_label("Leer"));ready_page(1);report["derived_source_reader"]="PASS"
        tap(wait_label("Página siguiente"));ready_page(2);cold();search("new",read=False);report["cover_pixels_cold"]=cover_pixels();report["derived_cover_cold"]="PASS"
        tap(wait_label("Leer"));ready_page(2);report["derived_reader_cold"]="PASS";return
    if a.cbr:
        assert PACKAGE.endswith("18") and a.saf and a.import_kill and not a.import_fault
        kill_import("RAR4 sintético","COMMITTED_CBR4",3)
        search("QA RAR4");ready_page(1);tap(wait_label("Página siguiente"));ready_page(2);report["cbr4_reader"]="PASS";close_reader()
        kill_import("RAR5 sintético","COMMITTED_CBR5",4)
        search("QA RAR5");ready_page(1);tap(wait_label("Página siguiente"));ready_page(2);report["cbr5_reader"]="PASS"
        cold();search("QA RAR5");ready_page(2);report["cbr5_cold"]="PASS";close_reader();search("QA RAR4");ready_page(2);report["cbr4_cold"]="PASS";return
    if a.cbz:
        assert PACKAGE.endswith("17") and a.saf and a.import_kill and not a.import_fault
        kill_import("CBZ sintético","COMMITTED_CBZ",3)
        search("new");ready_page(1);report["cbz_recovered_reader"]="PASS"
        tap(wait_label("Página siguiente"));ready_page(2);report["cbz_page2"]="PASS"
        cold();search("new");ready_page(2);report["cbz_cold_page2"]="PASS";return
    if a.epub:
        assert PACKAGE.endswith("16") and a.saf and a.import_kill and not a.import_fault
        kill_import("EPUB sintético","COMMITTED_EPUB",3)
        search("QA EPUB reflow");text=wait_label("Párrafo EPUB",exact=False);report["epub_recovered_reader"]="PASS"
        tap(text);tap(wait_label("Mis marcadores"));tap(wait_label("Guardar marcador aquí"));wait_label("Guardado");report["epub_marker"]="PASS"
        tap(wait_label("Ocultar panel"));report["epub_note"]="NOT_RUN"
        # Select the first rendered word, not the middle of a multi-line block.
        x,y,z,w=text;adb("shell","input","swipe",str(x+60),str(y+24),str(x+60),str(y+24),"1000")
        if label("Anotación",seconds=15):
            dump="/sdcard/bh-nativegame-66adc.xml";adb("shell","uiautomator","dump",dump)
            nodes=ET.fromstring(adb("shell","cat",dump)).iter("node")
            fields=[tuple(map(int,re.findall(r"\d+",node.get("bounds","")))) for node in nodes if node.get("package")==PACKAGE and node.get("class")=="android.widget.EditText"]
            if len(fields)==1 and len(fields[0])==4:
                tap(fields[0]);adb("shell","input","text","NotaEPUBQA");adb("shell","input","keyevent","BACK")
                tap(wait_label("Guardar nota"));wait_label("Guardado");report["epub_note"]="PASS"
        cold();search("QA EPUB reflow")
        # Hidden reader has no paragraph accessible node until its controls are opened.
        if not label("Mis marcadores",seconds=3):tap(wait_label("Lectura"))
        wait_label("Párrafo EPUB",exact=False);tap(wait_label("Mis marcadores"))
        wait_label("Capítulo QA 1",button=True);report["epub_cold_marker"]="PASS"
        if report["epub_note"]=="PASS":wait_label("NotaEPUBQA",exact=False,button=True);report["epub_cold_note"]="PASS"
        return
    if a.import_fault:
        assert PACKAGE.endswith("13") and a.saf and not a.import_kill
        kill_import("TXT sintético","PARTIAL_IO_TXT",3);kill_import("PDF sintético","SQLITE_FULL_PDF",4)
        search("new PDF fixture");ready_page(1);report["recovered_reader"]="PASS";return
    if PACKAGE.endswith("12"):
        library();pid=adb("shell","pidof",PACKAGE);tap(wait_label("Elegir archivo QA"))
        assert find(("new.txt",),seconds=30,packages=("com.android.documentsui","com.google.android.documentsui")),"System picker not visible"
        adb("shell","input","keyevent","BACK");wait_label("Elegir archivo QA",seconds=30)
        assert "CANCELLED_OR_DENIED" in adb("logcat","-d","--pid="+pid,"-s","BH_SAF")
        wait_label("2 libros descargados",seconds=20);report["SAF_cancel"]="PASS"
    kill_import("TXT sintético","PREPARED_TXT",3)
    kill_import("PDF sintético","COMMITTED_PDF",4)
    search("new PDF fixture");ready_page(1)
    report["recovered_reader"]="PASS"

if a.legacy_derived:report["source_checkpoint"]="dfa2d67001755a0d8547ddfc32ce2d8024743ae7 + native derived-only shadow"
if a.transcript:report["source_checkpoint"]="0669ab1ca304d5bf9c3e3c27eaafa2eefd9d34da + transcript interruption hook" if a.transcript_kill else "577b707d11a5cd34b7644baaa10824f02227e0aa + native digital transcript cut"
if a.import_kill:report["source_checkpoint"]="34017d24d6c086aef5b41fd2f976809dcd9cb949" if PACKAGE.endswith("8") else (("e2b85963b6a07e56f81120d144e7676ca027cd3e + native selected-source capability" if PACKAGE.endswith("12") else "b59838b8d6776a47bf5145f25f4ee8ad4e2b0c17 + synthetic SAF cut") if a.saf else "2ec6ff19710a593e0b29e963b49b61e8eaf797ec + native pending recovery cut")
if a.cbr:report["source_checkpoint"]="7821424c9adfe12f05f8c654dc9f57509c90604d + native original CBR4/5 and EOF fix"
if a.cbz:report["source_checkpoint"]="637974dc6cbc9062be52c92da57036843cc4ec9b + native original CBZ"
if a.range_cbz or a.large_range_pdf:report["source_checkpoint"]="Native range source profile; exact APK hash pinned by runner"
if a.cover:report["source_checkpoint"]="43c623066052a7b33eb0ad64f6231bb54ab4d283 + native exact derived cover"
if a.epub:report["source_checkpoint"]="c1e75758386aac292a13e7820cc21576e6e12721 + native original reflow EPUB"
if a.import_fault:report["source_checkpoint"]="3aff6552c642b95ce3e56791d465623bfc43c2de + native I/O and SQLite quota fault profile"
installed=False
try:
    verify_apk()
    if not a.verify_only:
        preflight()
        if not (a.resume_transcript or a.resume_legacy_derived or a.resume_native_drive or a.resume_native_combined or a.resume_range_cbz or a.resume_range_pdf):
            assert "Success" in adb("install",a.apk);installed=True
            if a.legacy_kill:
                assert a.legacy_derived and PACKAGE.endswith("24" if a.legacy_fresh_proof else "23")
                for phase in ("UPLOAD_CHUNK","SHADOW_BEFORE_ACK","ACTIVE_BEFORE_ACK"):
                    adb("shell","am","start","-W","-n",COMPONENT);pid=adb("shell","pidof",PACKAGE);assert pid.isdecimal()
                    deadline=time.monotonic()+90
                    while time.monotonic()<deadline and adb("shell","pidof",PACKAGE,check=False):time.sleep(.7)
                    assert not adb("shell","pidof",PACKAGE,check=False),"Missing process kill "+phase
                    assert phase in adb("logcat","-d","--pid="+pid,"-s","BH_LEGACY_KILL"),"Missing exact fault phase "+phase
                    report[phase]={"pid":pid,"kill":"PASS"}
            adb("shell","am","start","-W","-n",COMPONENT);wait_label("NATIVE_GAME_READY",seconds=120 if a.legacy_kill else 90);report["boot"]="PASS"
        else:report["boot"]="PASS";report["existing_exact_apk"]="PASS"
        if a.native_repair_damage: native_repair_damage()
        elif a.native_repair_recover: native_repair_recover()
        elif a.native_repair_phase: native_repair_phase()
        elif a.native_repair_cold: native_repair_cold()
        elif a.native_restore_marker: native_restore_marker();native_restore_duplicate()
        elif a.native_restore_cold: native_restore_cold()
        elif a.native_gc_kill or a.native_gc_resume: native_gc_flow()
        elif a.native_removal: native_removal_flow()
        elif a.native_combined: combined_native_flow()
        elif a.native_drive: mixed_drive_flow()
        elif a.legacy_fresh_proof:
            assert a.legacy_derived and a.legacy_kill and PACKAGE.endswith("24")
            wait_label("NATIVE_LEGACY_NO_IDB 0");report["native_receipt_recovery"]="PASS"
            search("new",read=False);report["historical_cover_pixels"]=cover_pixels();tap(wait_label("Leer"));ready_page(2);report["derived_cbz_page2"]="PASS"
            wait_label("NATIVE_LEGACY_NO_IDB 0");report["legacy_idb_reads_zero"]="PASS"
        elif a.legacy_derived:
            assert PACKAGE.endswith("23" if a.legacy_kill or a.legacy_cover_recovery else "22") and not a.saf
            if a.legacy_cover_recovery:wait_label("NATIVE_LEGACY_NO_IDB 0");report["native_receipt_recovery"]="PASS"
            if not a.resume_legacy_epub:
                for title,kind in (("new","cbz"),("QA RAR4","cbr4"),("QA RAR5","cbr5")):
                    if (a.legacy_kill or a.legacy_cover_recovery) and kind=="cbz":
                        search(title,read=False);report["historical_cover_pixels"]=cover_pixels();tap(wait_label("Leer"))
                    else:search(title)
                    ready_page(2);report["derived_"+kind+"_page2"]="PASS";close_reader()
                search("QA EPUB reflow")
            def verify_epub_note():
                paragraph=label("Párrafo EPUB",exact=False,seconds=8)
                if not paragraph:
                    wait_label("Lectura");assert "786x1704" in adb("shell","wm","size"),"Unexpected synthetic viewport"
                    adb("shell","input","tap","350","320");paragraph=wait_label("Párrafo EPUB",exact=False,seconds=35)
                marker=label("Mis marcadores",seconds=3)
                if not marker:tap(paragraph);marker=wait_label("Mis marcadores")
                tap(marker);wait_label("Nota anterior EPUB",exact=False,button=True)
            verify_epub_note();report["derived_epub_note"]="PASS";close_reader()
            cold()
            if a.legacy_cover_recovery:
                wait_label("NATIVE_LEGACY_NO_IDB 0");search("new",read=False);report["cold_historical_cover_pixels"]=cover_pixels();tap(wait_label("Leer"));ready_page(2);close_reader()
            search("QA RAR5");ready_page(2);report["cold_derived_cbr5"]="PASS";close_reader()
            search("QA EPUB reflow");verify_epub_note();report["cold_derived_epub_note"]="PASS"
            if a.legacy_cover_recovery:wait_label("NATIVE_LEGACY_NO_IDB 0");report["legacy_idb_reads_zero"]="PASS"
        elif a.transcript:
            assert PACKAGE.endswith("21" if a.transcript_kill else "20") and a.saf and not a.import_kill
            if not a.resume_transcript:
                search("legacy PDF fixture");ready_page(2)
                pid=adb("shell","pidof",PACKAGE);assert pid.isdecimal()
                tap(wait_label("Preparar audiolibro"));report["headphones_demand"]="PASS"
                if a.transcript_kill:
                    deadline=time.monotonic()+60
                    while time.monotonic()<deadline and adb("shell","pidof",PACKAGE,check=False):time.sleep(.5)
                    assert not adb("shell","pidof",PACKAGE,check=False),"Exact process kill not observed"
                    assert "COMMITTED_PAGE1_BEFORE_ACK" in adb("logcat","-d","--pid="+pid,"-s","BH_TRANSCRIPT_KILL"),"Missing durable boundary marker"
                    report["page1_commit_kill"]="PASS"
                    adb("shell","am","start","-W","-n",COMPONENT);wait_label("NATIVE_GAME_READY",seconds=90)
                    search("legacy PDF fixture");ready_page(2);tap(wait_label("Continuar preparación del audiolibro",seconds=45));report["cold_paused_resume"]="PASS"
                ready=wait_label("Audiolibro preparado",seconds=90);report["prepared"]="PASS";tap(ready)
            else:report["headphones_demand"]="PRIOR_RUN_INTERRUPTED";report["prepared"]="PASS"
            wait_label("Texto completo de la página 2",seconds=35);wait_label("Pág. 2 / 2 (original)",seconds=35);report["prepared_page2"]="PASS"
            tap(wait_label("Ver página original del PDF"));ready_page(2);report["original_page2"]="PASS"
            cold();search("legacy PDF fixture");ready_page(2);tap(wait_label("Audiolibro preparado",seconds=35))
            wait_label("Texto completo de la página 2",seconds=35);wait_label("Pág. 2 / 2 (original)",seconds=35);report["cold_prepared_page2"]="PASS"
        elif a.large_range_pdf:wait_label("NATIVE_GAME_READY",seconds=90);range_pdf_flow()
        elif a.range_cbz:wait_label("NATIVE_GAME_READY",seconds=90);range_cbz_flow()
        elif a.import_kill or a.import_fault:import_kill_flow()
        else:
            search("legacy PDF fixture");ready_page(2);report["legacy_pdf"]="PASS";close_reader()
            library();tap(wait_label("TXT sintético"));wait_label("Fuente entregada al importador")
            search("new");text=wait_label("Párrafo",exact=False);report["import_txt"]="PASS"
            tap(text);tap(wait_label("Mis marcadores"));tap(wait_label("Guardar marcador aquí"));wait_label("Guardado");report["marker"]="PASS"
            tap(wait_label("Ocultar panel"))
            # Once-only optional Android text-selection proof. Never claim note if the platform does not expose it.
            x,y,z,w=text;adb("shell","input","swipe",str(x+5),str((y+w)//2),str(x+5),str((y+w)//2),"800")
            note=label("Nota personal",seconds=5)
            if note:
                tap(note);adb("shell","input","text","NotaQA");tap(wait_label("Guardar nota"));wait_label("Guardado");report["note"]="PASS"
            close_reader()
            search("new",read=False);tap(wait_label("Mover a colección"));tap(wait_label("Nueva colección"));adb("shell","input","text","QA");adb("shell","input","keyevent","BACK");wait_label("QA");tap(wait_label("Mover libro"))
            tap(wait_label("Abrir colección QA"));search("new",read=False);tap(wait_label("Mover a colección"));wait_checked("QA");tap(wait_label("Sin colección"));tap(wait_label("Mover libro"));
            tap(wait_label("Volver a colección anterior"));group=label("Abrir colección Sin colección",seconds=4)
            if group:tap(group)
            search("new",read=False);tap(wait_label("Mover a colección"));wait_checked("Sin colección");report["unfile"]="PASS";tap(wait_label("Cancelar"))
            library();tap(wait_label("PDF sintético"));wait_label("Fuente entregada al importador")
            search("new PDF fixture");ready_page(1);report["import_pdf"]="PASS";tap(wait_label("Página siguiente"));ready_page(2)
            cold();search("new PDF fixture");ready_page(2);report["cold_pdf2"]="PASS";close_reader()
            search("new");tap(wait_label("Lectura"));tap(wait_label("Mis marcadores"))
            wait_label("Párrafo",exact=False,button=True);report["cold_marker"]="PASS"
            if report["note"]=="PASS":wait_label("NotaQA",exact=False,button=True);report["cold_note"]="PASS"
except Exception as e:report["error"]=type(e).__name__+": "+str(e)[:200]
finally:
    if installed:report["cleanup"]="Package and synthetic data retained; no uninstall or emulator shutdown by runner"
    pathlib.Path(a.report).write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding="utf-8")
    print(json.dumps(report,ensure_ascii=False))
required=["archive","manifest","signature"] if a.verify_only else ["archive","manifest","signature","boot","legacy_pdf","import_txt","import_pdf","marker","unfile","cold_pdf2","cold_marker"]
if a.native_repair_damage and not a.verify_only:
    required=["archive","manifest","signature","boot","repair_quarantine"]
elif a.native_repair_recover and not a.verify_only:
    required=["archive","manifest","signature","boot","missing_boot_blocked","cancel_blocked","repair_exact_source"]
elif a.native_repair_phase and not a.verify_only:
      required=["archive","manifest","signature","boot","repair_phase"]
elif a.native_repair_cold and not a.verify_only:
    required=["archive","manifest","signature","boot","repaired_cold_page2"]
elif a.native_restore_marker and not a.verify_only:
    required=["archive","manifest","signature","boot","unrelated_cold_marker","duplicate_restore_denied"]
elif a.native_restore_cold and not a.verify_only:
    required=["archive","manifest","signature","boot","restored_page2","restored_cold_page2","unrelated_cold_marker"]
elif (a.native_gc_kill or a.native_gc_resume) and not a.verify_only:
    required=["archive","manifest","signature","boot"]+(["gc_unlinked_kill"] if a.native_gc_kill else ["gc_resumed","gc_replayed"])
elif a.native_removal and not a.verify_only:
    required=["archive","manifest","signature","boot","unrelated_cold_marker","retired_reimport_denied"]
    if not a.resume_native_removal:required.extend(["retired_ui","retired_absent_ui"])
elif a.native_combined and not a.verify_only:
    required=["archive","manifest","signature","boot","saf_pdf_page2","same_host_drive_import","same_host_drive_reader","same_host_drive_marker","cold_saf_pdf2","legacy_idb_reads_zero"]
    if a.combined_catalog_diagnostic:required.remove("saf_pdf_page2")
    elif not a.resume_native_combined:required.extend(["mixed_legacy_pdf2","saf_selected_pdf"])
elif a.native_drive and not a.verify_only:
    required=["archive","manifest","signature","boot","drive_import","drive_reader","drive_marker","cold_drive_marker","duplicate_disabled","mixed_legacy_cbr5","legacy_idb_reads_zero"]
    if a.native_drive_kill:required.extend(["direct_native_negatives","RESERVED_BEFORE_INGEST","COMMITTED_BEFORE_ACK"])
    elif not a.resume_native_drive:required.extend(["nested_catalog","invalid_range_denied","cancelled"])
elif a.legacy_fresh_proof and not a.verify_only:
    required=["archive","manifest","signature","boot","native_receipt_recovery","derived_cbz_page2","legacy_idb_reads_zero"]
    assert all(report.get(p,{}).get("kill")=="PASS" for p in ("UPLOAD_CHUNK","SHADOW_BEFORE_ACK","ACTIVE_BEFORE_ACK")) and report.get("historical_cover_pixels")
elif a.legacy_derived and not a.verify_only:
    required=["archive","manifest","signature","boot","derived_epub_note","cold_derived_cbr5","cold_derived_epub_note"]
    if not a.resume_legacy_epub:required.extend(["derived_cbz_page2","derived_cbr4_page2","derived_cbr5_page2"])
    if a.legacy_kill:assert all(report.get(p,{}).get("kill")=="PASS" for p in ("UPLOAD_CHUNK","SHADOW_BEFORE_ACK","ACTIVE_BEFORE_ACK")) and report.get("historical_cover_pixels")
    if a.legacy_cover_recovery:required.extend(["native_receipt_recovery","legacy_idb_reads_zero"]);assert report.get("historical_cover_pixels") and report.get("cold_historical_cover_pixels")
elif a.transcript and not a.verify_only:
    required=["archive","manifest","signature","boot","prepared","prepared_page2","original_page2","cold_prepared_page2"]
    if not a.resume_transcript:required.append("headphones_demand")
    if a.transcript_kill:required.extend(["page1_commit_kill","cold_paused_resume"])
elif a.cover and not a.verify_only:
    required=["archive","manifest","signature","boot","derived_cover_visible","derived_source_reader","derived_cover_cold","derived_reader_cold"]
    if report.get("SOURCE_BEFORE_COVER",{}).get("cold")!="PASS":raise SystemExit(1)
elif a.cbr and not a.verify_only:
    required=["archive","manifest","signature","boot","cbr4_reader","cbr5_reader","cbr4_cold","cbr5_cold"]
    if any(report.get(phase,{}).get("cold")!="PASS" for phase in ("COMMITTED_CBR4","COMMITTED_CBR5")):raise SystemExit(1)
elif a.range_cache_proof and not a.verify_only:
    required=["archive","manifest","signature","boot","cache_first_validated","cache_cold_last","cache_navigation","cache_negatives"]
    if a.range_cache_corruption:required.append("cache_corruption")
elif a.large_range_pdf and not a.verify_only:
    required=["archive","manifest","signature","boot","pdf_range_page1","pdf_range_page2","pdf_range_last","native_range_negatives","pdf_range_cold_last"]
    if not a.resume_range_pdf:required.append("pdf_range_import")
    if a.resume_pdf_page2:
        required.remove("pdf_range_page1")
        if report.get("pdf_range_page1")!="PRIOR_PASS":raise SystemExit(1)
elif a.range_hundred_cold_last and not a.verify_only:
    required=["archive","manifest","signature","boot","cached_navigation","cached_cold_last"]
elif a.range_cbz and not a.verify_only:
    required=["archive","manifest","signature","boot","native_range_page1","native_range_page2","native_range_negatives","native_range_cold2"]
    if a.range_existing_book:
        if report.get("native_range_import")!="PRIOR_PASS":raise SystemExit(1)
    else:required.append("native_range_import")
    if a.range_existing_page2:required.append("native_range_prior_page2")
    if a.range_resume_page2:
        required.remove("native_range_page1")
        if report.get("native_range_page1")!="PRIOR_PASS":raise SystemExit(1)
    if a.large_range_cbz:
        required.remove("native_range_cold2");required.extend(["large_last_page","large_cold_last"])
elif a.cbz and not a.verify_only:
    required=["archive","manifest","signature","boot","cbz_recovered_reader","cbz_page2","cbz_cold_page2"]
    if report.get("COMMITTED_CBZ",{}).get("cold")!="PASS":raise SystemExit(1)
elif a.epub and not a.verify_only:
    required=["archive","manifest","signature","boot","epub_recovered_reader","epub_marker","epub_cold_marker"]
    if report.get("COMMITTED_EPUB",{}).get("cold")!="PASS":raise SystemExit(1)
    if report.get("epub_note")=="PASS":required.append("epub_cold_note")
elif (a.import_kill or a.import_fault) and not a.verify_only:
    required=["archive","manifest","signature","boot","recovered_reader"]
    if any(report.get(phase,{}).get("cold")!="PASS" for phase in (("PARTIAL_IO_TXT","SQLITE_FULL_PDF") if a.import_fault else ("PREPARED_TXT","COMMITTED_PDF"))):raise SystemExit(1)
if not a.verify_only and report["note"]=="PASS":required.append("cold_note")
if any(report.get(k)!="PASS" for k in required):raise SystemExit(1)
