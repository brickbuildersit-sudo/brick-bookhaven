# Inserted only into hash-pinned run-native-game-avd.py on disposable GitHub CI.
CORPUS='fd6be46baa4fb552d27f1578aaaae5cffb571496a4da73c97b6e031a1a188296'
LEGACY='70f874f2dcc7e1a5fa6056186686e5d7625cda9a688a0cd25058d170728457d1'
def tran_pid():
    value=adb("shell","pidof",PACKAGE);assert value.isdecimal();return value
def tran_logs(pid,tag):
    return adb("logcat","-d","--pid="+pid,"-v","brief","-s",tag+":I","*:S")
def tran_rows(pid,kind,source=CORPUS):
    hits={}
    for line in tran_logs(pid,"BH_TRANSCRIPT2").splitlines():
        match=re.search(r': '+kind+' '+source+r' page=(\d+) digest=([a-f0-9]{64}) receipt=([a-f0-9]{64}) extraction=(ocr|native|empty) confidence=(null|\d+) regions=(\d+) annotations=(\d+)$',line)
        if match:
            page=int(match[1]);value={'page':page,'digest':match[2],'receipt':match[3],'extraction':match[4],'confidence':None if match[5]=='null' else int(match[5]),'regions':int(match[6]),'annotations':int(match[7])}
            assert page not in hits or hits[page]==value,'Changed page receipt'
            hits[page]=value
    return hits
def tran_audit(pid,name):
    lines=tran_logs(pid,"BH_TRANSCRIPT2_UI").splitlines()
    values=[json.loads(l.split(name+" ",1)[1]) for l in lines if name+" " in l]
    assert len(values)==1,'Expected exactly one audit marker '+name
    return values[0]
def tran_screen(name):return common_screen(name)
def tran_original(page,total):
    wait_label(f"{page} / {total}",exact=False,seconds=90);wait_label("Página "+str(page),exact=True,seconds=90)
def tran_page(page,total):
    wait_label(f"Texto completo de la página {page}",seconds=60);wait_label(f"Pág. {page} / {total} (original)",seconds=60)
def tran_boot():
    pid=tran_pid()
    audit=tran_audit(pid,'BH_TRANSCRIPT2_AUDIT')
    assert audit=={'denied':12,'legacySource':LEGACY,'positive':True}
    # The boot audit had only one granted positive eight-byte range. No negative
    # request could consume a native source grant successfully.
    accepted=[s for s in tran_logs(pid,"BH_TRANSCRIPT2").splitlines() if "RANGE "+LEGACY+" " in s]
    assert len(accepted)==1 and "offset=0 bytes=8" in accepted[0]
    report.setdefault('bootProofs',[]).append({'pid':pid,'denied':audit['denied'],'positive':True})
    return pid
def actual_transcript2_flow():
    assert PACKAGE.endswith("65") and a.saf and a.transcript and not a.transcript_kill and not a.resume_transcript
    first=tran_boot();common_pass('BOOT_UI',{'audit':report['bootProofs'][-1],'screen':tran_screen('room')});common_begin('DIGITAL_READER')
    search("legacy PDF fixture");tran_original(2,2)
    tap(wait_label("Preparar audiolibro"));wait_label("Audiolibro preparado",seconds=90)
    assert len(tran_rows(first,'SEAL',LEGACY))==2,'Digital seal evidence'
    tap(wait_label("Audiolibro preparado"));tran_page(2,2);tran_screen("digital-prepared")
    tap(wait_label("Ver página original del PDF"));tran_original(2,2);close_reader();report["digital"]="PASS";common_pass('DIGITAL_READER',{'seals':list(tran_rows(first,'SEAL',LEGACY).values()),'page':2});common_begin('SAF_ORIGINAL')
    library();tap(wait_label("Elegir archivo QA"))
    system=("com.android.documentsui","com.google.android.documentsui")
    item=find(("new.pdf",),seconds=15,packages=system)
    if not item:
        menu=find(("Show roots","Mostrar raíces","Abrir desde"),seconds=4,packages=system)
        if menu:tap(menu)
        root=find(("BookHaven QA Synthetic",),seconds=15,packages=system)
        if root:tap(root)
        item=find(("new.pdf",),seconds=15,packages=system)
    tap(item)
    wait_label("3 libros descargados",seconds=90)
    assert "SELECTED_SYNTHETIC_new.pdf" in tran_logs(first,"BH_SAF")
    search("new");tran_original(1,18);tran_screen("original")
    report["saf_original"]="PASS";common_pass('SAF_ORIGINAL',{'source':CORPUS,'page':1,'total':18});common_begin('HEADPHONES')
    tap(wait_label("Preparar audiolibro"));report["headphones_demand"]="PASS"
    deadline=time.monotonic()+240
    while time.monotonic()<deadline and not tran_rows(first,'SEAL'):
        assert tran_pid()==first
        time.sleep(.4)
    assert tran_rows(first,'SEAL'),'No complete OCR page before pause'
    common_pass('HEADPHONES',{'pageSeal':list(tran_rows(first,'SEAL').values())});common_begin('PAUSE')
    tap(wait_label("Pausar preparación",seconds=25));wait_label("Continuar preparación del audiolibro",seconds=90)
    tran_original(1,18)
    paused=tran_rows(first,'SEAL');assert 1<=len(paused)<18 and set(paused)==set(range(1,len(paused)+1))
    tran_screen("paused")
    report["pause"]="PASS";report["pausedSeals"]=list(paused.values());common_pass('PAUSE',{'seals':report['pausedSeals']});common_begin('RESUME')
    cold();second=tran_boot();assert second!=first
    cursor=tran_audit(second,"BH_TRANSCRIPT2_CURSOR")
    assert cursor=={'done':len(paused),'status':'paused','total':18}
    search("new");tran_original(1,18);tap(wait_label("Continuar preparación del audiolibro",seconds=45))
    wait_label("Audiolibro preparado",seconds=600)
    completed=tran_rows(second,'SEAL')
    assert set(completed)==set(range(len(paused)+1,19)),'Resume must not reseal durable prefix'
    all_rows={**paused,**completed};assert all(v['extraction']==('ocr' if n<17 else 'empty' if n==17 else 'native') for n,v in all_rows.items())
    assert all(1<=v['regions']<=2 for n,v in all_rows.items() if n<17)
    assert any("SOURCE "+CORPUS+" pages=18 bytes=423981" in s for s in tran_logs(second,"BH_TRANSCRIPT2").splitlines())
    tap(wait_label("Audiolibro preparado"));tran_page(1,18);tran_screen("ocr-prepared")
    tap(wait_label("Ver página original del PDF"));tran_original(1,18)
    tap(wait_label("Página siguiente"));tran_original(2,18)
    tap(wait_label("Audiolibro preparado"));tran_page(2,18);tran_screen("ocr-page2")
    report["completed"]="PASS";report["seals"]=list(all_rows.values());common_pass('RESUME',{'seals':report['seals'],'page':2});common_begin('COLD')
    cold();third=tran_boot();assert third not in (first,second)
    cur=tran_audit(third,"BH_TRANSCRIPT2_CURSOR");assert cur=={'done':18,'status':'ready','total':18}
    audit=tran_audit(third,"BH_TRANSCRIPT2_COLD");assert len(audit['pages'])==18
    for n,v in enumerate(audit['pages'],1):
        assert v['page']==n and v['digest']==all_rows[n]['digest'] and v['kind']==all_rows[n]['extraction']
    cold_rows=tran_rows(third,'READ');assert all(cold_rows[n]==all_rows[n] for n in range(1,19))
    assert not tran_rows(third,'SEAL'),'Unexpected cold reseal'
    search("new");tran_original(2,18);tap(wait_label("Audiolibro preparado"));tran_page(2,18);tran_screen("cold-page2")
    report["cold"]="PASS";report["coldReads"]=list(cold_rows.values());common_pass('COLD',{'reads':report['coldReads'],'page':2,'checkpoint':common_device.checkpoint()})
