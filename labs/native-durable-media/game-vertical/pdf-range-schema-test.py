"""Exact source-specific SQL cap experiment; no live database access."""
import json,pathlib,re,sqlite3,sys
root=pathlib.Path(sys.argv[1]).resolve() if len(sys.argv)>1 else pathlib.Path(__file__).resolve().parents[3]
lab=root/"labs/native-durable-media"
profile=json.loads((lab/"game-vertical/large-comic-profiles.json").read_text())["pdf"]
schema=(lab/"logical/normalized/src/lab/bookhaven/logical/NormalizedSchema.java").read_text()
ddl=re.search(r'"(CREATE TABLE media\([^"\n]+)"',schema).group(1)
sha,size=profile["rawSha"],profile["size"];old="WHEN 'pdf' THEN 67108864"
replacement=f"WHEN 'pdf' THEN CASE WHEN size={size} AND sha256='{sha}' THEN {size} ELSE 67108864 END"
assert ddl.count(old)==1
for label,sql in [("default",ddl),("explicit-profile",ddl.replace(old,replacement))]:
    db=sqlite3.connect(":memory:");db.execute(sql)
    for name,digest,n in [("exact",sha,size),("wrong-hash","0"*64,size),("wrong-size",sha,size+1),("ordinary","1"*64,1024)]:
        try:db.execute("INSERT INTO media VALUES(?,?,?,?)",(name,digest,"pdf",n));accepted=True
        except sqlite3.IntegrityError:accepted=False
        assert accepted==(name=="ordinary" or label=="explicit-profile" and name=="exact"),(label,name,accepted)
    print("PASS",label)
