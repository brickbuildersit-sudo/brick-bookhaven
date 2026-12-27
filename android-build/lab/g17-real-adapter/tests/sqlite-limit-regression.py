#!/usr/bin/env python3
"""Pure SQLite reproduction of the generated Android query bound. No Android claims."""
import ast,pathlib,sqlite3,re,sys
root=pathlib.Path(sys.argv[1])
stage=root/'android-build/lab/g17-real-adapter/typed-stage.py'
source=root/'android-build/src/org/brick/bookhaven/r13/ReadingPositionStore.java'
tree=ast.parse(stage.read_text())
pairs=[]
for node in ast.walk(tree):
 if isinstance(node,ast.Call) and isinstance(node.func,ast.Name) and node.func.id=='replace' and len(node.args)==3:
  a,b=node.args[1:3]
  if isinstance(a,ast.Constant) and isinstance(b,ast.Constant) and isinstance(a.value,str) and 'null, null, null, null, null)) {' in a.value:pairs.append((a.value,b.value))
assert len(pairs)==1,pairs
original=source.read_text()
assert original.count(pairs[0][0])==1
corrected=original.replace(*pairs[0])
assert re.search('null, null, null, null, null, "513"\\)\\) \\{',corrected), 'LIMIT must be the eighth argument, not seventh ORDER BY'
db=sqlite3.connect(':memory:')
db.execute('CREATE TABLE position (book TEXT PRIMARY KEY, page INTEGER, block INTEGER, narrating INTEGER, updatedAt INTEGER, structureVersion INTEGER)')
columns='book,page,block,narrating,updatedAt,structureVersion'
try:db.execute('SELECT '+columns+' FROM position ORDER BY 513').fetchall()
except sqlite3.OperationalError as e:
 print('REPRODUCED old generated SQL:',str(e))
else:raise AssertionError('Expected old bad ORDER BY to fail')
assert len(db.execute('SELECT '+columns+' FROM position LIMIT 513').fetchall())==0
db.executemany('INSERT INTO position VALUES (?,?,?,?,?,?)',((str(i),0,0,0,0,0) for i in range(512)))
assert len(db.execute('SELECT '+columns+' FROM position LIMIT 513').fetchall())==512
db.executemany('INSERT INTO position VALUES (?,?,?,?,?,?)',(('b'+str(i),0,0,0,0,0) for i in range(2)))
assert len(db.execute('SELECT '+columns+' FROM position LIMIT 513').fetchall())==513
assert 'if(++count>512)throw new IllegalStateException("LAB_POSITION_LIMIT")' in stage.read_text()
print('PASS corrected generated query limit, empty/512/514 fixture rows, fail-closed 513th sentinel')
