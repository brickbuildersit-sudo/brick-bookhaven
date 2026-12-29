import {createProductCatalogPort} from './product-catalog-port.mjs';
/** The isolated candidate requests native authority explicitly. Never open IndexedDB as a fallback. */
export async function openProductLibrary({host,storage,createBrowser,createCandidate}){
 const url=new URL(host.location.href),mode=url.searchParams.get('catalogOwner');
 if(mode===null)return createBrowser(storage);
 if(mode!=='native-v1'||url.searchParams.getAll('catalogOwner').length!==1)throw Error('Autoridad de biblioteca inválida.');
 const port=createProductCatalogPort(host);
 if(!port||typeof createCandidate!=='function')throw Error('Biblioteca nativa no disponible. Tus datos se conservan.');
 try{const repository=await createCandidate({port,storage,createBrowser});if(repository?.nativeAuthority!==true)throw Error('Biblioteca nativa no confirmada.');return repository;}
 catch(error){port.close();throw error;}
}
