// A package may register only scoped, size-bounded, hash-verified resources.
// This module does not apply a skin; registration requires an approved renderer.
const PARTS=['room','wardrobe','decoration','ambience'];
const safeId=value=>typeof value==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const hash64=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const allowedMime=new Set(['image/png','image/webp','image/svg+xml','audio/ogg','video/webm','application/json']);
const toHex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
function validAssetPath(path,prefix){
 return typeof path==='string'&&path.startsWith(prefix)&&/^\/assets\/packs\/[a-z0-9-]+(?:\/[A-Za-z0-9_.-]+)+$/.test(path)
  && !path.split('/').some(part=>part==='.'||part==='..');
}
function validAsset(asset,prefix){
 return validAssetPath(asset?.path,prefix)&&hash64(asset.sha256)
  && Number.isSafeInteger(asset.bytes)&&asset.bytes>0&&asset.bytes<=32*1024*1024
  && allowedMime.has(asset.mime)&&typeof asset.license==='string'&&asset.license.trim().length>0
  && typeof asset.credit==='string'&&asset.credit.trim().length>0;
}
export function validatePackManifest(manifest){
  if(!safeId(manifest?.id)||manifest.schema!==1||!Number.isSafeInteger(manifest.version)||manifest.version<1)throw Error('Manifest inválido.');
  const prefix='/assets/packs/'+manifest.id+'/',paths=new Set(),assets=[];
  for(const part of PARTS){
    const entries=manifest.parts?.[part];
    if(!Array.isArray(entries)||!entries.length||entries.length>100)throw Error('Componente incompleto: '+part);
    for(const asset of entries){
      if(!validAsset(asset,prefix)||paths.has(asset.path))throw Error('Asset inválido o duplicado: '+part);
      assets.push({...asset,part});
      paths.add(asset.path);
    }
  }
  if(assets.reduce((sum,asset)=>sum+asset.bytes,0)>150*1024*1024)throw Error('Paquete excede límite local.');
  return assets;
}
export async function verifyPackManifest(manifest,readAsset,{subtle=globalThis.crypto?.subtle}={}){
  const assets=validatePackManifest(manifest);
  if(!subtle)throw Error('No hay verificador de integridad.');
  for(const asset of assets){
    const data=await readAsset(asset.path);
    if(!(data instanceof Uint8Array)||data.byteLength!==asset.bytes)throw Error('Tamaño de asset inconsistente.');
    if(toHex(await subtle.digest('SHA-256',data))!==asset.sha256)throw Error('Hash de asset inconsistente.');
  }
  return {id:manifest.id,version:manifest.version,assets:assets.map(asset=>asset.path),
    parts:Object.fromEntries(PARTS.map(part=>[part,assets.filter(asset=>asset.part===part).map(asset=>asset.path)]))};
}
