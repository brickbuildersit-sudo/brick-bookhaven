import {getComic} from './comic-library.mjs';
import {getStoredPdf} from './pdf-library.mjs';
import {openPdfBlob} from './local-books.mjs';
import {getPdfPreparation,preparePdfAudio,needsLocalOcrUpgrade,getPreparedPdfPage,searchPreparedPdf} from './pdf-audio.mjs';
export {needsLocalOcrUpgrade};
export const graphicDocumentPorts=Object.freeze({getComic,getPdf:getStoredPdf,openPdf:openPdfBlob,getPreparation:getPdfPreparation,prepare:preparePdfAudio});
export const preparedPagePorts=Object.freeze({getPage:getPreparedPdfPage,search:searchPreparedPdf});