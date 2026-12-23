"""Measure painted paw-contact displacement of the actual frozen R6 atlas.
Silhouette only: no pose inference for hidden limbs, no image warping.
"""
import json, numpy as np
from PIL import Image
from pathlib import Path
P=Path(__file__).resolve().parents[2];m=json.loads((P/'motion-assets/flow-manifest.json').read_text())['clips']['mushu/walk'];w,h=m['w'],m['h'];cels=[];thumbnails=[]
for s in m['sheets']:
    im=np.asarray(Image.open(P/'motion-assets'/s['file']).convert('RGBA'))
    for i in range(s['count']):
        cel=im[i//s['cols']*h:(i//s['cols']+1)*h,i%s['cols']*w:(i%s['cols']+1)*w]
        cels.append(cel[:,:,3]>100)
        thumb=np.asarray(Image.fromarray(cel).resize((84,62))).astype('float32')/255
        thumb[:,:,:3]*=thumb[:,:,3,None];thumbnails.append(thumb)
def groups(b):
    ys,xs=np.where(b);ground=ys.max()
    band=b[ground-6:ground+1].any(0)
    g=np.where(np.diff(np.pad(band.astype(int),1)))[0].reshape(-1,2)
    return int(ys.min()),int(ground),[(float(x+y)/2,int(y-x)) for x,y in g if y-x>=20]
obs=[groups(b) for b in cels]
# Candidate visible contact is a broad silhouette in the bottom 7px.
# Match only same front/rear half, plausible +2..9px displacement, similar width.
rows=[];allf=[];allr=[]
for i,((_,_,a),(_,_,b)) in enumerate(zip(obs,obs[1:])):
    fd=[];rd=[]
    for x,width in a:
        options=[(abs(z-x),z,zw) for z,zw in b if (z<160)==(x<160) and 2<=z-x<=9 and abs(width-zw)<=8]
        if options:
            _,z,zw=min(options);(fd if x<160 else rd).append(z-x)
    if fd:allf+=fd
    if rd:allr+=rd
    rows.append({'frame':i,'frontDxAtlas':fd,'rearDxAtlas':rd,'medianDxAtlas':float(np.median(fd+rd)) if fd+rd else None})
union=allf+allr
median=float(np.median(union));factor=m['displayHeight']/m['contentHeight'];distance=median*factor*m['count']
worldRate=median*factor*m['fps']
result={'source':m['sourceSha256'],'count':len(cels),'notes':'heuristic visible-contact band, not rig skeleton; hidden paws remain unverified; pure side profile only','frontContactsMatched':len(allf),'rearContactsMatched':len(allr),'frontMedianAtlasPxPerCel':float(np.median(allf)),'rearMedianAtlasPxPerCel':float(np.median(allr)),'medianAtlasPxPerCel':median,'atlasToWorldFront':factor,'oldStrideWorldPx':m['stride'],'measuredStrideWorldPx':distance,'measuredSpeedWorldPxPerSec':worldRate,'oldSpeedMismatchPct':(m['stride']/distance-1)*100,'baselineRangeAtlas':[min(b for _,b,_ in obs),max(b for _,b,_ in obs)],'topRangeAtlas':[min(a for a,_,_ in obs),max(a for a,_,_ in obs)],'frames':rows}
old=m['stride']/m['count']/factor;residual_before=float(np.mean(np.abs(np.array(union)-old)));residual_after=float(np.mean(np.abs(np.array(union)-median)))
result['meanAbsSlipAtlasPxPerCelBefore']=residual_before
result['meanAbsSlipAtlasPxPerCelAfter']=residual_after
result['meanAbsSlipReductionPct']=(1-residual_after/residual_before)*100
result['loopSeam']={'originalCels':[0,71],'selectedCels':[35,70],'premultipliedRgbaMAEOriginal':float(np.mean(np.abs(thumbnails[71]-thumbnails[0]))),'premultipliedRgbaMAESelected':float(np.mean(np.abs(thumbnails[70]-thumbnails[35]))),'adjacentMedian':float(np.median([np.mean(np.abs(a-b)) for a,b in zip(thumbnails,thumbnails[1:])]))}
out=P/'captures/r7-walk-audit.json';out.parent.mkdir(exist_ok=True);out.write_text(json.dumps(result,indent=2))
print(json.dumps({k:v for k,v in result.items() if k!='frames'},indent=2))
