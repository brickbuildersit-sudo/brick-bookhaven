#!/usr/bin/env python3
"""Compare only verified serialized Network training-state bytes, in memory; never writes model bytes."""
from pathlib import Path
import hashlib,struct,json,sys
TYPES={11:'Series',53:'Input',111:'Series',160:'Convolve',207:'Tanh',561:'Maxpool',614:'XYTranspose',664:'SummLSTM',23553:'LSTM',88552:'RTLReversed',88594:'LSTM',165882:'LSTM',1429598:'Softmax'}
sha=lambda x:hashlib.sha256(x).hexdigest()
def compare_network(a,b):
    assert len(a)==len(b)
    dif={i:(x,y) for i,(x,y) in enumerate(zip(a,b)) if x!=y}
    assert set(dif)==set(TYPES) and all(v==(0,2) for v in dif.values()),'Unexpected non-training byte difference'
    normalized=bytearray(b);rows=[]
    for i,label in TYPES.items():
        name=label.encode();start=i-len(name)-5
        # Network::Serialize: NT_NONE (0), little-endian string length, type name, training_, needs_to_backprop_.
        encoded=b'\x00'+struct.pack('<I',len(name))+name
        assert a[start:i]==b[start:i]==encoded and a[i+1]==b[i+1], 'Training state header mismatch'
        normalized[i]=a[i];rows.append({'offset':i,'networkType':label,'default':a[i],'candidate':b[i]})
    assert bytes(normalized)==a
    return bytes(normalized),rows
out=Path(sys.argv[1]);report=[]
for lang in ('eng','spa'):
    a=(out/(lang+'-default-components/model.lstm')).read_bytes();b=(out/(lang+'-rebuilt-components/model.lstm')).read_bytes()
    normal,rows=compare_network(a,b)
    altered=bytearray(b);altered[-1]^=1
    try:compare_network(a,altered)
    except AssertionError:pass
    else:raise AssertionError('Non-training byte mutation accepted')
    raw=(out/(lang+'-rebuilt.traineddata')).read_bytes();target=(out/(lang+'-default.traineddata')).read_bytes();assert raw.count(b)==1
    compared=raw.replace(b,normal,1);assert compared==target
    report.append({'language':lang,'lstmBytes':len(a),'rawBytes':len(raw),'trainingFlags':rows,'rawTargetSha256':sha(target),'normalizedComparisonSha256':sha(compared),'nonTrainingStateBytesExact':True,'nonTrainingMutationDenied':True})
print(json.dumps({'scope':'comparison in memory only; exact float sources; not historical quantizer/training tool identity','networkSerializeSource':{'5.5.0':'cfddbfd43ae0e0ba79e254aa7bbd0a194234e9aa','5.3.0':'23a6c35410e2787414b44e7615f239c5d839f3ef'},'trainingStateEnumSource':{'5.5.0':'feb1206f58379b1de02ddcdf9a0975e368280544','5.3.0':'0a62baf29b9a09fecbe5eaf39b0056df4ee7e969'},'models':report},indent=2))
