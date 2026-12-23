// Build-time only. No keys, recipients, deployment, or network access required.
import {readFile,writeFile} from 'node:fs/promises';
const b=await readFile(new URL('./assets/scene.webp',import.meta.url));
await writeFile(new URL('./scene.generated.mjs',import.meta.url),'export default '+JSON.stringify('data:image/webp;base64,'+b.toString('base64'))+';\n');
console.log('Generated local embedded scene:',b.length,'bytes');
