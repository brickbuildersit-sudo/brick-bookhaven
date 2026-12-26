function addPositionedWord(lines,line,word,y){
 if(!word.str||!Number.isFinite(y))return line;
 if(!line||Math.abs(line.y-y)>Math.max(3,(word.height||8)*.55)){
  line={text:'',y,size:word.height||Math.abs(word.transform?.[3])||12};lines.push(line);
 }
 line.text+=(line.text&&!/\s$/.test(line.text)&&!/^\s/.test(word.str)?' ':'')+word.str;
 line.size=Math.max(line.size,word.height||0);return line;
}
function addPlainWord(row,word,y,prevY){
 if(prevY!==null&&Number.isFinite(y)&&Math.abs(y-prevY)>Math.max(3,(word.height||8)*.55)&&row.at(-1)!=='\n')row.push('\n');
 if(word.str){
  if(row.length&&row.at(-1)!=='\n'&&!/\s$/.test(row.at(-1))&&!/^\s/.test(word.str))row.push(' ');
  row.push(word.str);
 }
 if(word.hasEOL&&row.at(-1)!=='\n')row.push('\n');
 return Number.isFinite(y)?y:prevY;
}
// Legacy PDF plain extraction, independent of page loading and permissions.
export function pdfTextSpans(items){
      let prevY=null;const row=[],lines=[];let line=null;
      for(const word of items){
        if(typeof word.str!=='string')continue;
        const y=word.transform?.[5];
        line=addPositionedWord(lines,line,word,y);
        // Preserve plain extraction line breaks independently of positioned spans.
        prevY=addPlainWord(row,word,y,prevY);
      }
 return {row,lines};
}
