import {readFileSync,statSync,realpathSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
/** Verify only explicitly listed runtime dependencies, never books or art. */
export function verifyVendorRuntime(root,manifest){
 const checked=[],canonicalRoot=realpathSync(root);
 for(const component of manifest.components){
  for(const file of component.files){
   const full=resolve(root,file.path),rel=relative(root,full);
   if(rel.startsWith('..')||isAbsolute(rel))throw Error('Vendor path escape');
   const resolved=realpathSync(full),actualRelative=relative(canonicalRoot,resolved);
   if(actualRelative.startsWith('..')||isAbsolute(actualRelative))throw Error('Vendor symlink escape');
   if(!statSync(full).isFile()||statSync(full).size!==file.size)throw Error('Vendor size mismatch: '+file.path);
   const actual=createHash('sha256').update(readFileSync(full)).digest('hex');
   if(actual!==file.sha256)throw Error('Vendor hash mismatch: '+file.path);
   checked.push(file.path);
  }
 }
 return checked;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const root=process.env.BOOKHAVEN_VENDOR_DIR;
 if(!root){console.log('NOT_RUN: supplied vendored runtime assets absent; no full SBOM claim.');}
 else{
  const manifest=JSON.parse(readFileSync(new URL('../docs/VENDORED-RUNTIME.json',import.meta.url),'utf8'));
  const checked=verifyVendorRuntime(root,manifest);
  console.log('PASS: '+checked.length+' selected vendor runtime hashes, not full SBOM/CVE.');
 }
}
