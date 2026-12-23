"""Decode every shipped R22 muggle idle cel and prove no face/body deformation."""
from pathlib import Path
import json, numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[2]
entry=json.loads((ROOT/'authoring-flow/r22/blink-manifest-entry.json').read_text())
audit=json.loads((ROOT/'captures/r22/blink-source-audit.json').read_text())
assert entry['w']==385 and entry['h']==396 and entry['count']==72 and entry['fps']==24 and entry['loop']
w,h=entry['w'],entry['h']
base=np.array(Image.open(ROOT/'assets/massiel/casual-read.png').convert('RGBA'))
closed=np.array(Image.open(ROOT/'captures/r22/blink-closed.png').convert('RGBA'))
allowed=np.zeros((h,w),bool)
for x0,y0,x1,y1 in audit['regions']: allowed[y0:y1,x0:x1]=True
index=0;closed_frames=[];changed_counts=[]
for tile in entry['sheets']:
    sheet=Image.open(ROOT/'motion-assets'/tile['file']).convert('RGBA')
    assert sheet.size==(w*tile['cols'],h*((tile['count']+tile['cols']-1)//tile['cols']))
    for n in range(tile['count']):
        x=n%tile['cols']*w;y=n//tile['cols']*h
        frame=np.array(sheet.crop((x,y,x+w,y+h)))
        # Lossless WebP exact colour and alpha.
        assert np.array_equal(frame[:,:,3],base[:,:,3]),f'frame {index} silhouette changes'
        changed=np.any(frame!=base,axis=2)
        assert not np.any(changed & ~allowed),f'frame {index} moved pixels outside eyelid region'
        if np.any(changed):
            assert np.array_equal(frame,closed),f'frame {index} is a blended/unknown face'
            closed_frames.append(index)
            changed_counts.append(int(changed.sum()))
        index+=1
assert index==72
assert closed_frames==audit['closed_frames']
assert len(set(changed_counts))==1 and changed_counts[0]==audit['changed_pixels']
# Natural quick closed hold; ends and beginning are bit-identical open cels.
assert 0 not in closed_frames and 71 not in closed_frames
assert max(closed_frames)-min(closed_frames)+1==len(closed_frames)==2
print(json.dumps({'status':'PASS','decoded_frames':index,'closed_frames':closed_frames,
    'closed_duration_ms':round(1000*len(closed_frames)/entry['fps'],2),
    'pixels_per_frame':w*h,'closed_changed_pixels':changed_counts[0],
    'outside_eyelids_changed_pixels':0,'alpha_changes':0,'interpolated_faces':0,
    'seamless_open_loop_endpoints':True},indent=2))
