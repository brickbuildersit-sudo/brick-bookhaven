import {createBookHydrator} from './book-hydrator.mjs';
import {createShelfStorage,planImportCommit} from './shelf-storage.mjs';
import {createLibraryImporter,bookImportServices} from './library-import-services.mjs';
import {metadataOnly,hydrateBookContents} from './book-content.mjs';
import {planRemoval,unreferencedMedia} from './shelf-organization.mjs';
import {IDENTITY_VERSION} from './book-identity.mjs';
import {forgetPdfPreparation} from './pdf-audio.mjs';

// Logical repository boundary; the R50.5 storage keys, IndexedDB databases and
// native position store are unchanged. No schema migration is performed here.
export function createLibraryRepository(storage, {media=bookImportServices,
  forgetPreparation=forgetPdfPreparation}={}) {
  const shelf = createShelfStorage(storage);
  const hydrator=createBookHydrator(hydrateBookContents);
  shelf.migrateIdentities();
  let blockedWrite;
  const blockWrites=reason=>{blockedWrite=reason;};
  function persist(state) {
    if(blockedWrite)throw blockedWrite;
    shelf.save({...state, identityVersion:IDENTITY_VERSION, books: metadataOnly(state.books)});
  }
  async function collectRemoved(book, remaining) {
    const tasks = {
      pdf: [media.forgetPdf, forgetPreparation],
      comic: [media.forgetComic],
      text: [media.forgetBookText],
      cover: [media.forgetAssignedCover]
    };
    const cleanup = unreferencedMedia(book, remaining).flatMap(({kind,key}) =>
      tasks[kind].map(remove => Promise.resolve().then(() => remove(key))));
    const results = await Promise.allSettled(cleanup);
    return results.every(result => result.status === 'fulfilled');
  }
  return {
    initial: shelf.initial,
    get damaged() { return shelf.damaged; },
    hydrateBook: hydrator.hydrate,
    persist,
    blockWrites,
    stageImport: planImportCommit,
    stageRemoval: planRemoval,
    collectRemoved,
    createImporter: options => createLibraryImporter(storage, {...options,onUncertainCommit:blockWrites})
  };
}
