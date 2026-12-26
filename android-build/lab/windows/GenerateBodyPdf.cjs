// Original, deterministic two-page QA PDF with body text (no external media).
const fs=require('node:fs'),path=require('node:path');
const dir=process.argv[2];if(!dir)throw Error('Pass a dedicated fixture directory');
const pages=[[
 'Original body page one',
 'The reading test contains several ordinary sentences in the body.',
 'The content should remain associated with the first original page.',
 'A quiet library is a useful place to read and make a note.',
 'This paragraph is intentionally long enough for native extraction.'
],[
 'Original body page two',
 'The second page has its own independent words and paragraphs.',
 'The reader must preserve the original page when preparing narration.',
 'The local test verifies the document without an external service.',
 'A second marker can be placed here after navigating the transcript.'
]];
const c=pages.map(lines=>'BT /F1 12 Tf 40 690 Td '+lines.map((l,i)=>(i?'0 -24 Td ':'')+'('+l+') Tj').join(' ')+' ET');
const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',...c.map(x=>'<< /Length '+Buffer.byteLength(x)+' >>\nstream\n'+x+'\nendstream')];
let pdf='%PDF-1.4\n',offsets=[];objects.forEach((o,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});const off=Buffer.byteLength(pdf);pdf+='xref\n0 8\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n'+off+'\n%%EOF\n';
fs.writeFileSync(path.join(dir,'bookhaven-qa-body.pdf'),pdf,{flag:'wx'});
