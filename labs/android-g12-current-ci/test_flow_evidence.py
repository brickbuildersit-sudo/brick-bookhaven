from flow_evidence import parse_marker,safe_label,snapshot_markers
yes=['gain=0.2805','gain=0.0','music_toggle=false','music_track=snow','local_files=1','local_receipt imported=1 failed=0 duplicate=0 cancelled=0','saf_result=exact_fixture','drive_fixture=login_ok','drive_event=catalog','drive_ui=submit','update_native=link','update_ui=open','speech=start','update=ready']
no=['gain=nan','gain=Infinity','gain=-1','gain=1.5','music_track=secret','music_toggle=false\nother','local_files=100','local_receipt imported=1 failed=0 duplicate=0 cancelled=0 URI=secret','saf_result=content://private','drive_event=connected token=x','drive_fixture=secret','update_ui=password','update_native=install','speech=secret']
for m in yes:assert parse_marker('I/BH_G12_FLOW( 123): '+m)==m,m
for m in no:assert parse_marker('I/BH_G12_FLOW( 123): '+m) is None,m
assert parse_marker('I/BH_G17_UPD(123): ALLOW_status')=='ALLOW_status'
assert parse_marker('I/BH_G17_UPD(123): ALLOW_secret') is None
assert safe_label('g12-integrated-synthetic.txt')=='g12-integrated-synthetic.txt'
assert safe_label('Vincular')=='Vincular'
assert safe_label('private_user_name') is None
assert safe_label('content://private') is None
assert safe_label('Vincular secret') is None
assert snapshot_markers(['gain=0.0']*300)['count']==300
print('PASS finite scoped event/UI label allowlist, hostile values rejected')

from flow_evidence import valid_bounds,hit_intersection,foreground_allowed,select_unique
v=(786,1704)
assert valid_bounds('[0,0][786,1704]',v)==(0,0,786,1704)
for b in ('[-1,0][10,10]','[1,2][3,4]','[0,0][787,1704]','[0,0][786,1705]','[10,10][0,0]','prefix[0,0][20,20]','[0,0][20,20]\nother','[0,0][20,20]extra'):
 assert valid_bounds(b,v) is None,b
assert hit_intersection((0,0,100,100),(90,90,200,200))==(90,90,100,100)
assert hit_intersection((0,0,100,100),(95,95,200,200)) is None
assert hit_intersection((0,0,100,100),(110,110,200,200)) is None
assert foreground_allowed('topResumedActivity=ActivityRecord{123 u0 org.brick.bookhaven.g12flowbase/.MainActivity t1}',{'org.brick.bookhaven.g12flowbase'})
assert not foreground_allowed('topResumedActivity=ActivityRecord{123 u0 com.other/.Activity t1}',{'org.brick.bookhaven.g12flowbase'})
assert not foreground_allowed('topResumedActivity=ActivityRecord{123 u0 org.brick.bookhaven.g12flowbase/.MainActivity t1}\nmResumedActivity: ActivityRecord{321 u0 com.other/.Activity t2}',{'org.brick.bookhaven.g12flowbase'})
assert not foreground_allowed('',{'org.brick.bookhaven.g12flowbase'})
assert select_unique({}) is None and select_unique({1:'exact'})=='exact'
try:select_unique({1:'first',2:'second'});raise AssertionError('ambiguous accepted')
except RuntimeError:pass
print('PASS exact viewport, label hit intersection, foreign or multiple foreground, ambiguous action negatives')

assert parse_marker('I/Other(123): I/BH_G12_FLOW(123): gain=0.2') is None
assert parse_marker('I/BH_G12_FLOW(123): gain=0.2 token=secret') is None

from flow_evidence import provider_preflight_outputs,recovery_allowed,verified_new_pid
known=provider_preflight_outputs({'com.android.documentsui':'package:com.android.documentsui','com.android.providers.media.module':'package:com.android.providers.media.module','com.android.providers.downloads':'package:com.android.providers.downloads.evil'})
assert known['com.android.documentsui'] and known['com.android.providers.media.module']
assert not known['com.android.providers.downloads']
assert recovery_allowed('expected','expected','123')
assert not recovery_allowed('expected','foreign','123')
assert not recovery_allowed('expected','expected','123 456')
assert not recovery_allowed('expected','expected','0')
assert verified_new_pid('123','124') and not verified_new_pid('123','123') and not verified_new_pid('123','0') and not verified_new_pid('123','')
assert parse_marker('I/BH_G12_FLOW(123): saf_provider=verified_system_media_documents')=='saf_provider=verified_system_media_documents'
assert parse_marker('I/BH_G12_FLOW(123): saf_provider=verified_system_attacker') is None
assert parse_marker('I/BH_G12_FLOW(123): saf_authority=content://secret') is None
assert parse_marker('I/BH_G12_FLOW(123): panel=settings')=='panel=settings'
assert parse_marker('I/BH_G12_FLOW(123): panel=private') is None
print('PASS known system package exactness, no foreign PID restart, new PID validation, finite provider/panel observations')

for v in ('surface=settings','touch=settings music 393 748 150 450 690 1','pointer=music','reader_fixture=visible_exact_excerpt','drive_prompt=LOGIN_START'):
 assert parse_marker('I/BH_G12_FLOW(123): '+v)==v
for v in ('surface=private','touch=settings music 9999 748 150 450 690 1','pointer=credential','reader_fixture=visible_exact_excerpt token=x','drive_prompt=secret'):
 assert parse_marker('I/BH_G12_FLOW(123): '+v) is None
print('PASS finite touch/surface/reader/Drive prompt markers, malformed denied')

for v in ('gesture=settings 393 748 13 660 250 690 7 90 386 680 0 250 1','sheet_scroll=100 2','drive_field=EXACT','drive_field=PREFIX_17','drive_field=EMPTY','drive_field=OTHER'):
 assert parse_marker('I/BH_G12_FLOW(123): '+v)==v,v
for v in ('gesture=settings 393 748 13 660 250 690 7 90 386 691 0 250 1','drive_field=PREFIX_18','drive_field=password','drive_field=EXACT raw=x'):
 assert parse_marker('I/BH_G12_FLOW(123): '+v) is None,v
print('PASS finite scroll and fixture-input enums, no values accepted')

for v in ('drive_event=catalogV2','catalog_native=root_first 1 0 true owner=current','catalog_ui=folder 0 5 false owner=current','gesture_origin=sheet 13 660','update_field=EXACT','drive_range=good2'):
 assert parse_marker('I/BH_G12_FLOW(123): '+v)==v
for v in ('catalog_ui=folder 0 5 false owner=foreign','catalog_native=private-id 1 0 true owner=current','gesture_origin=sheet -1 660','update_field=raw','drive_range=raw'):
 assert parse_marker('I/BH_G12_FLOW(123): '+v) is None
print('PASS finite typed catalog/current owner, exact origin and synthetic transfer IDs')
