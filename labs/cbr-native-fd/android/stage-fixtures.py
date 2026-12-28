"""Build only the exact original synthetic/public fixture set from verified spool run."""
import hashlib,json,pathlib,shutil,sys
run,output=map(pathlib.Path,sys.argv[1:])
output.mkdir(exist_ok=False)
report=json.loads((run/'report.json').read_text())
selected=('high4','high5','solid-predecessor-bad-crc','rar4-solid-flag')
manifest={}
for label in selected:
 row=next(x for x in report['results'] if x['id']==label)
 src=run/'sources'/(label+'.rar')
 if label=='rar4-solid-flag':src=run/'sources'/'rar4-solid-flag.rar'
 assert src.stat().st_size==row['sourceBytes'] and hashlib.file_digest(src.open('rb'),'sha256').hexdigest()==row['sha']
 shutil.copyfile(src,output/(label+'.cbr'))
 entries={}
 if row['published']:
  index=json.loads((run/label/'index.json').read_text())
  for entry in index['entries']:
   proof={k:v for k,v in entry.items() if k in ('width','height','pixel')}
   proof['sha']=entry['sha256']
   entries[entry['name']]=proof
 if label=='rar4-solid-flag':
  # Its valid first record is the exact synthetic ComicInfo. The second file's
  # RAR4 solid bit was mutated. Reject only after the genuine native EOF.
  metadata=b'<ComicInfo><Title>QA RAR4</Title><Series>Fixture</Series></ComicInfo>'
  entries['ComicInfo.xml']={'sha':hashlib.sha256(metadata).hexdigest()}
 manifest[label]={'size':row['sourceBytes'],'sha':row['sha'],'entries':entries}
(output/'fixtures.json').write_text(json.dumps(manifest,sort_keys=True))
