// Build-time only. No keys, recipients, deployment, or network access required.
import {readFile,writeFile} from 'node:fs/promises';
const b=await readFile(new URL('./assets/scene.webp',import.meta.url));
await writeFile(new URL('./scene.generated.mjs',import.meta.url),'export default '+JSON.stringify('data:image/webp;base64,'+b.toString('base64'))+';\n');
console.log('Generated local embedded scene:',b.length,'bytes');
const denial=Object.fromEntries(await Promise.all([['deniedSceneUrl','denied-scene.webp'],['hatMotionUrl','hat-reaction.webm'],['hatMotionMp4Url','hat-reaction.mp4'],['hatRestUrl','hat-rest.webp']].map(async ([key,file])=>[key,'data:'+(file.endsWith('.webm')?'video/webm':file.endsWith('.mp4')?'video/mp4':'image/webp')+';base64,'+(await readFile(new URL('./assets/'+file,import.meta.url))).toString('base64')])));
await writeFile(new URL('./denied.generated.mjs',import.meta.url),'export default '+JSON.stringify(denial)+';\n');
