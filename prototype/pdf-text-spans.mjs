// Legacy PDF plain extraction, independent of page loading and permissions.
export function pdfTextSpans(items){
      let prevY=null;const row=[],lines=[];let line=null;
      for(const word of items){
        if(typeof word.str!=='string')continue;
        const y=word.transform?.[5];
        if(word.str&&Number.isFinite(y)){if(!line||Math.abs(line.y-y)>Math.max(3,(word.height||8)*.55)){line={text:'',y,size:word.height||Math.abs(word.transform?.[3])||12};lines.push(line);}line.text+=(line.text&&!/\s$/.test(line.text)&&!/^\s/.test(word.str)?' ':'')+word.str;line.size=Math.max(line.size,word.height||0);}
        // PDF stores positioned spans: break lines for actual EOL or sizable
        // baseline changes. Plain extraction is best effort for multi-column
        // and complex layouts, not visual page reproduction.
        if(prevY!==null&&Number.isFinite(y)&&Math.abs(y-prevY)>Math.max(3,(word.height||8)*.55)&&row.at(-1)!=='\n')row.push('\n');
        if(word.str){
          if(row.length && row.at(-1)!=='\n' && !/\s$/.test(row.at(-1)) && !/^\s/.test(word.str))row.push(' ');
          row.push(word.str);
        }
        if(word.hasEOL&&row.at(-1)!=='\n')row.push('\n');
        if(Number.isFinite(y))prevY=y;
      }
 return {row,lines};
}
