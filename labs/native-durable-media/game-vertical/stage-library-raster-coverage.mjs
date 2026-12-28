import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
export function stageLibraryRasterCoverage(out,tag='BH_PDF_WARM'){
 if(!['BH_PDF_WARM','BH_CBR_PHASE'].includes(tag))throw Error('Unexpected fixed diagnostic tag');
 const proto=join(out,'assets/prototype'),game=join(proto,'game.mjs');
 copyFileSync(join(dirname(fileURLToPath(import.meta.url)),'library-raster-coverage.mjs'),join(proto,'library-raster-coverage.mjs'));
 let s=readFileSync(game,'utf8');
 const edits=[
  ["function frame(ts){","let hiddenRaster=false;function frame(ts){"],
  ["done=st.begin('room-draw');draw();done();","const coverStart=performance.now(),covered=canSkipRoomRaster($('sheet'),cv);st.add('coverage-check',performance.now()-coverStart);if(covered!==hiddenRaster){hiddenRaster=covered;console.info('"+tag+" library-raster-'+(covered?'suspended':'resumed')+' '+Math.round(performance.now()));}if(!covered){done=st.begin('room-draw');draw();done();}else st.add('room-raster-skipped',0);"]
 ];
 for(const [a,b] of edits){if(s.split(a).length!==2)throw Error('Raster policy preimage: '+a.slice(0,60));s=s.replace(a,b);}
 writeFileSync(game,"import {canSkipRoomRaster} from './library-raster-coverage.mjs';\n"+s);
 const diag=join(proto,'shelf-timing.mjs');s=readFileSync(diag,'utf8');writeFileSync(diag,s.replace("'shelf-raf','longtask'","'shelf-raf','longtask','coverage-check','room-raster-skipped'"));
 writeFileSync(join(out,'synthetic-library-raster-enabled'),'1');
}
