#!/usr/bin/env python3
"""Independent Unicode CER/WER oracle, no accent/punctuation/case forgiveness."""
import json,sys,math,unicodedata
def norm(t):return ' '.join(unicodedata.normalize('NFC',str(t)).split())
def distance(a,b):
    row=list(range(len(b)+1))
    for i,x in enumerate(a):
        nxt=[i+1]
        for j,y in enumerate(b):nxt.append(min(nxt[-1]+1,row[j+1]+1,row[j]+(x!=y)))
        row=nxt
    return row[-1]
def metrics(expected,actual):
    a,b=norm(expected),norm(actual)
    return dict(chars=len(a),charErrors=distance(a,b),words=len(a.split()),wordErrors=distance(a.split(),b.split()))
def percentile(xs,p):
    return sorted(xs)[math.ceil(p*len(xs))-1] if xs else None
def summarize(rows):
    assert rows
    count=lambda k:sum(x[k] for x in rows)
    ms=[x['ms'] for x in rows]
    return dict(n=len(rows),p50=percentile(ms,.5),p95=percentile(ms,.95),max=max(ms),cer=count('charErrors')/count('chars'),wer=count('wordErrors')/count('words'),regionMatches=sum(x['regions']==x['columns'] for x in rows))
def analyze(ref,events):
    expected={x['page']:x for x in ref['pages'] if x['extraction']=='ocr'}
    rows=[x['data'] for x in events if x['kind']=='PAGE']
    assert [x['page'] for x in rows]==list(expected),'Missing/repeated/out-of-order page result'
    for r in rows:
        e=expected[r['page']];assert r['lang']==e['language'] and r['columns']==e['columns']
        assert isinstance(r['ms'],int) and r['ms']>=0 and isinstance(r['recognized'],str)
        assert all(r[k]==v for k,v in metrics(e['expected'],r['recognized']).items()),('CER/WER mismatch',r['page'])
    overall=summarize(rows)
    native=[x['data'] for x in events if x['kind']=='SUMMARY'];assert len(native)==1
    for k,v in overall.items():assert abs(native[0][k]-v)<1e-9,(k,v,native[0][k])
    return dict(overall=overall,groups={l+'-'+str(c):summarize([r for r in rows if r['lang']==l and r['columns']==c]) for l in ('es','en') for c in (1,2)},perPage=rows)
if __name__=='__main__':
    if sys.argv[1:]==['--selftest']:
        assert metrics('pingüino','pinguino')==dict(chars=8,charErrors=1,words=1,wordErrors=1)
        assert metrics('Árbol  azul','A\u0301rbol\n azul')['charErrors']==0
        assert metrics('uno dos','dos uno')['wordErrors']==2
        assert percentile(list(range(1,17)),.95)==16
        print('PASS accent/NFC/word-order/nearest rank oracle')
    else:
        ref,events=[json.load(open(p,encoding='utf-8')) for p in sys.argv[1:3]]
        print(json.dumps(analyze(ref,events),ensure_ascii=False,indent=2))
