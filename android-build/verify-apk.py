import hashlib,json,pathlib,sys,zipfile
from verify_zip_assets import verify_zip_assets
apk, assets, badging, perms = map(pathlib.Path,sys.argv[1:5])
source=pathlib.Path(sys.argv[5]) if len(sys.argv)>5 else None
with zipfile.ZipFile(apk) as z:
    members=verify_zip_assets(z,assets)
    assert z.testzip() is None
    for f in ['AndroidManifest.xml','classes.dex','resources.arsc','assets/prototype/index.html','assets/prototype/game.mjs','assets/prototype/local-player.mjs','assets/prototype/scene-context.mjs']:
        assert f in members,f
    assert z.read('classes.dex').startswith(b'dex\n')
    for track in ('herbs.ogg','snow-queen.ogg'):
        name='assets/assets/music/'+track
        assert name in members and z.getinfo(name).compress_type==zipfile.ZIP_STORED, name
    files=[f for f in assets.rglob('*') if f.is_file()]
    for f in files:
        name='assets/'+str(f.relative_to(assets))
        assert name in members,name
        assert hashlib.sha256(z.read(name)).digest()==hashlib.sha256(f.read_bytes()).digest(),name
    layout=json.loads(z.read('assets/prototype/scene-layout.json'))
    assert layout['candle'] is False
    assert layout['chair']=={'x':111,'y':405,'height':175},layout
    assert layout['fire']=={'x':36,'y':221,'height':62},layout
    assert layout['telescope']=={'asset':'props/telescope_3q','flip':True,'height':134,'x':405,'y':295},layout
    assert not any('candle' in n.lower() or 'steam' in n.lower() for n in members if n.startswith(('assets/assets/','assets/motion-assets/')))
    legacy_files=[n for n in members if n.startswith('assets/legacy/')]
    assert not legacy_files,'Old classic room packaged'
    assert not any(n.startswith('assets/prototype/qa/') for n in members),'Inactive remote adapter packaged'
    assert 'assets/prototype/native-library-lab.mjs' not in members, 'Native LAB adapter packaged'
    assert not any(n.endswith(('.pdf','.epub')) for n in members if n.startswith('assets/')),'Bundled books not allowed'
    for required in ['original-catalog-r49.mjs','library-catalog-r49.mjs','library-drive-dialog-r49.mjs','rar-reader-r49.mjs','rar-worker-r49.js','zip-preflight-r49.mjs','original-library.mjs','pdf-library.mjs','book-covers.mjs','book-shelf.mjs','drive-cover-preview.mjs','panels.css','pack-market.mjs','pack-market.css','pack-catalog.mjs','private-updates-ui.mjs','app-about.mjs']:
        assert 'assets/prototype/'+required in members, required
    for name in ['prototype/book-content.mjs','prototype/cover-processing.mjs','prototype/book-binding.mjs','assets/packs/bookhaven-wizarding-base/binding/cover-frame.png','assets/packs/bookhaven-wizarding-base/binding/spine.png','assets/packs/bookhaven-wizarding-base/binding/paper.png','assets/reader/demo-cover-flat-r25.png']:
        assert 'assets/'+name in members,name
    assert 'assets/assets/market/wizarding-room.png' in members
    thumbnail_hash=hashlib.sha256(z.read('assets/assets/market/wizarding-room.png')).hexdigest()
    assert thumbnail_hash=='eb7e8b211f19d35999c27fa601bbad5ddd16ebd1c08c03e08829f18b14227782'
    flow_count=0
    if 'assets/motion-assets/flow-manifest.json' in members:
        flow=json.loads(z.read('assets/motion-assets/flow-manifest.json'))
        for key,clip in flow['clips'].items():
            sheets=clip.get('sheets') or [{'file':clip['file']}]
            for sheet in sheets:
                name=f"assets/motion-assets/{sheet['file']}"
                assert name in members,(key,name)
            flow_count+=1
        drink=flow['clips']['massiel/drink']
        assert drink['count']==120 and drink['fps']==24 and drink['ownsCup'] is True and len(drink['sheets'])==6
        assert sum(x['count'] for x in drink['sheets'])==120 and drink['sourceSha256']=='10ff5e8c5aaa6769da94b6bfc7bd18559cab7551684644711898bbcc2c3a253a'
        drink_hashes={x['file']:hashlib.sha256(z.read('assets/motion-assets/'+x['file'])).hexdigest() for x in drink['sheets']}
        assert 'assets/prototype/motion.mjs' not in members,'Rejected R2/R3 runtime staged'
    # Compare every packaged staged file to its frozen source counterpart.
    # The staged tree is read-only after packaging; removed legacy assets are intentionally omitted.
    verified_source_count=0
    if source:
        for f in files:
            original=source/f.relative_to(assets)
            assert original.is_file(),('Staged file missing in frozen source',str(original))
            assert hashlib.sha256(f.read_bytes()).digest()==hashlib.sha256(original.read_bytes()).digest(),('Source drift',str(original))
            verified_source_count+=1
    vendor_count=sum(1 for n in members if n.startswith('assets/prototype/vendor/'))
    assert not any(n.startswith('assets/prototype/vendor/libarchive/') for n in members),'Obsolete archive engine staged'
    for name in ['libarchive-r49/bsdtar-core.js','libarchive-r49/bsdtar-core.wasm','libarchive-r49/LICENSE','libarchive-r49/LICENSES/libarchive-COPYING']:
        assert 'assets/prototype/vendor/'+name in members,name
    if 'assets/prototype/local-books.mjs' in members:
        for name in ['pdfjs/pdf.min.mjs','pdfjs/pdf.worker.min.mjs','fflate/index.mjs','pdfjs/LICENSE','fflate/LICENSE']:
            assert 'assets/prototype/vendor/'+name in members,name
permission_text=perms.read_text()
import re
permissions=sorted(re.findall(r"uses-permission(?:-sdk-\d+)?: name='([^']+)'",permission_text))
assert permissions==['android.permission.ACCESS_NETWORK_STATE','android.permission.FOREGROUND_SERVICE','android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK','android.permission.INTERNET','android.permission.POST_NOTIFICATIONS','android.permission.REQUEST_INSTALL_PACKAGES'],permission_text
badging_text=badging.read_text()
release=json.loads((pathlib.Path(__file__).resolve().parent.parent/'christmas/official-release.json').read_text())
assert f"name='{release['packageName']}'" in badging_text
assert "application-label:'BookHaven'" in badging_text
assert "launchable-activity: name='org.brick.bookhaven.r13.MainActivity'" in badging_text
assert f"versionName='{release['versionName']}'" in badging_text and f"versionCode='{release['versionCode']}'" in badging_text
assert f"minSdkVersion:'{release['minSdk']}'" in badging_text and "targetSdkVersion:'35'" in badging_text
print(json.dumps({'status':'PASS_STATIC_SIGNATURE_AND_ASSET_INTEGRITY','apk':apk.name,'sha256':hashlib.sha256(apk.read_bytes()).hexdigest(),'bytes':apk.stat().st_size,'bundled_files':len(files),'flow_clips':flow_count,'drink_frames':120,'drink_atlas_sha256':drink_hashes,'verified_vendor_files':vendor_count,'legacy_files':len(legacy_files),'verified_source_files':verified_source_count,'room_layout':layout,'market_thumbnail_sha256':thumbnail_hash,'permissions':permissions,'android_runtime':'NOT_RUN: requires emulator or physical Android'},indent=2))
