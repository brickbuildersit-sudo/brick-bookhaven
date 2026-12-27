// Original tiny reflow EPUB. No images, fixed layout, remote URLs, DRM, or private text.
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
export async function reflowFixture(vendorFile){
 const expected='5b481cfde32ce03ade6f88e8be3561ffacb56962ae4451da4506b0ed3a6c378c';
 if(createHash('sha256').update(readFileSync(vendorFile)).digest('hex')!==expected)throw Error('Unverified fflate input');
 const {zipSync,strToU8}=await import(pathToFileURL(vendorFile).href);
 const chapter=n=>`<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Capítulo QA ${n}</title></head><body><h1>Capítulo QA ${n}</h1>${Array.from({length:12},(_,i)=>`<p>Párrafo EPUB ${n}.${i+1}. La página de prueba tiene una señal única y un relato original para verificar la lectura.</p>`).join('')}</body></html>`;
 const contents={mimetype:'application/epub+zip','META-INF/container.xml':'<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>','OEBPS/content.opf':'<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/" version="3.0" unique-identifier="id"><metadata><dc:identifier id="id">urn:uuid:bookhaven-qa-epub</dc:identifier><dc:title>QA EPUB reflow</dc:title><dc:creator>BookHaven Lab</dc:creator><dc:language>es</dc:language></metadata><manifest><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="c2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>','OEBPS/c1.xhtml':chapter(1),'OEBPS/c2.xhtml':chapter(2)};
 const bytes=Buffer.from(zipSync(Object.fromEntries(Object.entries(contents).map(([name,value])=>[name,strToU8(value)])),{level:0,mtime:new Date(2020,0,1)}));
 return {name:'new.epub',kind:'epub',bytes,hash:createHash('sha256').update(bytes).digest('hex'),size:bytes.length};
}
