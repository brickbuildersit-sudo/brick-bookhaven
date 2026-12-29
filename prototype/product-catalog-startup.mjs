import {createCandidateLibraryRepository} from './product-catalog-repository.mjs';
import {activateFreshCandidate,inspectLegacyCatalog,migrateLegacyCatalog} from './product-catalog-migration.mjs';
import {scanBrowserTranscripts,copyBrowserTranscript} from './native-transcript-migration.mjs';
import {productChoice,showProductRecovery} from './product-catalog-recovery.mjs';
function hasLegacyInventory(storage){return Object.values(inspectLegacyCatalog(storage).raw).some(value=>value!==null);}
function migrate(options){
 const {storage,port,host}=options;
 return migrateLegacyCatalog({storage,port,host,scanTranscripts:scanBrowserTranscripts,copyTranscript:copyBrowserTranscript,authorize:async(e,b)=>(await port.call('catalogAuthorizeMigration',e,b))?.authorized===true});
}
function migrationChoice(options){
 return productChoice(options.container,{title:'Migrar biblioteca',detail:'Verificaremos libros, marcadores y transcripciones antes de activar el nuevo almacenamiento. La biblioteca anterior permanecerá intacta.',choices:[
  {label:'Verificar y migrar',run:()=>migrate(options)},
  {label:'Cancelar',cancel:true,run:()=>{throw Error('Migración pendiente; tus datos se conservan.');}}
 ]});
}
export async function startProductCandidate(options){
 const {port,storage,container}=options;
 const status=await port.call('catalogStatus');
 if(status.mode==='ACTIVE'&&status.pending>0)await showProductRecovery(container,port,status);
 else if(['EMPTY','SHADOW'].includes(status.mode)){
  try{await activateFreshCandidate(options);}catch(error){if(!hasLegacyInventory(storage))throw error;await migrationChoice(options);}
 }
 return createCandidateLibraryRepository({...options,allowFreshCandidate:false});
}
