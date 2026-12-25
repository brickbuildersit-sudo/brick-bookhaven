// Hand-authored small line glyphs matching Bookhaven's brass fantasy UI.
// Icons convey action, never rely on color alone; SVG uses currentColor.
const glyphs={
 bell:['M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zM10 20a2 2 0 0 0 4 0M12 2v2'],download:['M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5'],
 move:['M2 6h7l2 2h10v11H2zM11 13h12m-4-4 4 4-4 4'], wifi:['M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0M8 16a6 6 0 0 1 8 0M12 20h.01'], mobile:['M3 20v-4m6 4v-8m6 8V8m6 12V4'], selectall:['M3 3h18v18H3zM7 12l3 3 7-7'], sortnumber:['M3 5h5L3 19m10-12h8m-8 5h6m-6 5h4'], sorttitle:['M2 19l5-14 5 14M4 13h6m5-6h7m-7 5h5m-5 5h3'], folder:['M2 6h7l2 2h11v13H2z'], folderplus:['M2 6h7l2 2h11v13H2zM12 11v7m-3-3h6'],
 bookmark:['M6 3h12v18l-6-4-6 4z'],
 catalog:['M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],confirm:['M4 12l6 6L20 6'],remove:['M5 7h14l-1 14H6L5 7M3 7h18M9 7V3h6v4M10 10v8M14 10v8'],
 left:['M15 5l-7 7 7 7'],right:['M9 5l7 7-7 7'],anchor:['M12 2v20M2 12h20M12 6l6 6-6 6-6-6z'],
 portrait:['M4 3h16v18H4zM8 6h8v12H8zM12 8a3 3 0 0 0 0 6m-3 3h6'],hat:['M2 19c2-2 3-2 6-3L12 3l3 7 3 6 4 3-5 2H7zM10 13l5 1'],
 clock:['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 6v6l4 2'],wand:['M5 20L18 7l2 2L7 22zM7 3v5M4.5 5.5h5M18 2v4m-2-2h4'],
 broom:['M17 3l-9 12M7 13l6 4-6 6-6-4zM5 17l5 4M8 15l4 3'],
 map:['M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16'],
 memory:['M3 13c0 5 3 8 9 8s9-3 9-8M3 13c0-2 4-3 9-3s9 1 9 3-4 3-9 3-9-1-9-3M12 3c4 3-4 4 0 7'],
 talk:['M3 4h18v12H9l-6 5zM7 8h10m-10 4h7'],star:['M12 2l3 7h7l-5 5 2 8-7-5-7 5 2-8-5-5h7z'],

 close:['M6 6l12 12M18 6L6 18'],
 pause:['M8 4h3v16H8zM14 4h3v16h-3z'],
 play:['M7 4l14 8-14 8z'],
 stop:['M6 6h12v12H6z'],
 library:['M3 3h18v18H3zM5 11h14M5 19h14M7 5v5m5-5v5m4-5v5M7 13v5m5-5v5m4-5v5'],
 local:['M2 6h8l2 2h10v13H2zM12 10v8m-3-3 3 3 3-3'],
 drive:['M5 15a5 5 0 1 1 1-10 6 6 0 0 1 11 3 4 4 0 1 1 2 7M12 10v11m-4-4 4 4 4-4'],
 search:['M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14zM15 15l6 6'],
 refresh:['M20 8a9 9 0 0 0-16-2L2 9m0-6v6h6M4 16a9 9 0 0 0 16 2l2-3m0 6v-6h-6'],
 openbook:['M5 5h13v16H5zM5 5l10-2v16L5 21M15 3h3v18'],
 reverse:['M3 12h18m-14-4-4 4 4 4m10-8 4 4-4 4'],
 rotate:['M19 7A9 9 0 1 0 21 14M19 2v5h-5'],
 returnbook:['M3 3h18v15H3zM5 16h14M7 5v9m4-9v9m5-9 2 9M12 18v4m-3-3 3 3 3-3'],
 more:['M5 12h.1M12 12h.1M19 12h.1'],
 cover:['M4 3h16v18H4zM4 17l5-5 3 3 4-4 4 4M14 7h.1'],

 read:['M12 6c-3-3-6-3-10-2v15c4-1 7-1 10 2 3-3 6-3 10-2V4c-4-1-7-1-10 2zm0 0v15','M5 8h3m-3 4h3m8-4h3m-3 4h3'],
 page:['M5 3h11l3 3v15H5zM16 3v4h3','M8 13h9m-3-3 3 3-3 3'],
 audio:['M3 13v-2a9 9 0 0 1 18 0v2M3 12h2a2 2 0 0 1 2 2v5H5a2 2 0 0 1-2-2zm18 0h-2a2 2 0 0 0-2 2v5h2a2 2 0 0 0 2-2z'],
 wardrobe:['M12 8a2.5 2.5 0 1 0-2.5-2.5M12 8v2L2 17a1 1 0 0 0 .6 2h18.8a1 1 0 0 0 .6-2L12 10'],
 pet:['M12 21c-4.4-3-8.5-6.2-8.5-10.1A4.7 4.7 0 0 1 12 8.4a4.7 4.7 0 0 1 8.5 2.5C20.5 14.8 16.4 18 12 21z'],
 cat:['M4 10 3 3l6 4a10 10 0 0 1 6 0l6-4-1 7a8 8 0 1 1-16 0zM9 13h.1M15 13h.1M10.5 17 12 18l1.5-1M12 18v1'],
 drink:['M3 8h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6zM17 9h2a3 3 0 0 1 0 6h-2M2 21h18M7 2c-2 2 2 3 0 5m5-5c-2 2 2 3 0 5'],
 steam:['M4 19h16M8 15c-4-4 4-5 0-9M12 15c-4-4 4-6 0-11M16 15c-4-4 4-5 0-9'],
 telescope:['M3 8l15-5 2 5L5 13zM8 12v3m2 0-5 7m5-7 5 7m-5-7h0M18 3l3-1 2 6-3 1'],
 snitch:['M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0','M9 12C6 6 3 6 1 5c1 4 3 7 8 8M15 12c3-6 6-6 8-7-1 4-3 7-8 8M11 10l2 4'],
 landscape:['M3 3h18v18H3zM3 16l5-6 4 5 4-3 5 5M15 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0'],
 'window-open':['M3 21V3h18v18H3zM12 3L7 6v14l5 1V3zM12 9h9M12 15h9M16 3v18','M9 12h1'],
 'window-close':['M3 21V3h18v18H3zM12 3v18M3 9h18M3 15h18','M10 12h4'],
 fire:['M12 3c2 5-1 6 2 8 1-1 2-2 2-4 4 4 5 6 4 9-1 4-4 6-8 6-5 0-8-3-8-7 0-3 2-6 5-9-1 4 1 6 2 6 1-3 1-6 1-9z','M12 15c2 2 3 3 2 5-1 1-3 1-4-1s0-3 2-4z'],
 extinguish:['M12 3c2 5-1 6 2 8 1-1 2-2 2-4 4 4 5 6 4 9-1 4-4 6-8 6-5 0-8-3-8-7 0-3 2-6 5-9','M3 3l18 18'],
 chair:['M6 10V7a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3M5 16h14v3H5zM5 16H3v-4a2 2 0 0 1 4 0v4m10 0v-4a2 2 0 0 1 4 0v4h-2M7 19v3m10-3v3'],
 person:['M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8zm-8 18v-2a7 7 0 0 1 7-6h2a7 7 0 0 1 7 6v2z'],
 lock:['M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3'],
 info:['M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zm0 9v6m0-10h.01']
};
export function actionIcon(id){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.65');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');
 for(const d of glyphs[id]||glyphs.info){const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',d);svg.append(p);}
 return svg;
}
