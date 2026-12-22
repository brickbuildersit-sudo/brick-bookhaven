import * as T from '../vendor/three.mjs';
const PI=Math.PI;
export function createRoom(canvas,onAction){
 const scene=new T.Scene(), camera=new T.PerspectiveCamera(42,1,.1,75);
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});renderer.setPixelRatio(Math.min(1.6,devicePixelRatio||1));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.16;
 const hemi=new T.HemisphereLight(0xc9ddff,0x39241a,2.2); scene.add(hemi); const moon=new T.DirectionalLight(0xb5d7ff,2.5);moon.position.set(-4,7,4);moon.castShadow=true;moon.shadow.mapSize.set(1024,1024);moon.shadow.camera.left=-8;moon.shadow.camera.right=8;moon.shadow.camera.top=7;moon.shadow.camera.bottom=-6;scene.add(moon);
 let root,skin,lamplight,firelight,flames=[],stars=[],interact=[],decorGroup,reduceMotion=false,lampOn=true,decoration='plant',raf;const pointer=new T.Vector2(),ray=new T.Raycaster();
 function mat(color,roughness=.78,metalness=0){return new T.MeshStandardMaterial({color,roughness,metalness})}
 const dark=mat(0x201b20), glass=mat(0x30425c,.18,.35);
 function mesh(g,m,x,y,z,group=root){let o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;group.add(o);return o}
 function box(w,h,d,m,x,y,z,group=root){return mesh(new T.BoxGeometry(w,h,d),m,x,y,z,group)}
 function cyl(rt,rb,h,m,x,y,z,group=root,n=24){return mesh(new T.CylinderGeometry(rt,rb,h,n),m,x,y,z,group)}
 function globe(r,m,x,y,z,group=root){return mesh(new T.SphereGeometry(r,20,14),m,x,y,z,group)}
 function link(o,action){o.userData.action=action;interact.push(o);return o}
 function g(x=0,y=0,z=0,p=root){let t=new T.Group();t.position.set(x,y,z);p.add(t);return t}
 function lamp(x,z){let t=g(x,.55,z);let brass=mat(skin.metal,.35,.65);link(cyl(.16,.27,.09,brass,0,0,0,t),'lamp');cyl(.035,.06,.57,brass,0,.3,0,t);let shade=link(cyl(.12,.41,.34,mat(0xe4c18e,.8),0,.72,0,t),'lamp'); shade.material.emissive=new T.Color(skin.glow);shade.material.emissiveIntensity=.22;lamplight=new T.PointLight(skin.glow,13,4.2,2);lamplight.position.set(0,.58,0);t.add(lamplight)}
 function decor(){if(decorGroup){root.remove(decorGroup);dispose(decorGroup)}decorGroup=g(2.85,1.44,-2.35);let m=mat(skin.metal,.5,.4);if(decoration==='plant'){cyl(.31,.19,.32,mat(0xa56946),0,.14,0,decorGroup);for(let i=0;i<9;i++){let leaf=globe(.18,mat([0x3f754d,0x629452,0x95a15e][i%3]),Math.cos(i*2.4)*.21,.43+(i%3)*.13,Math.sin(i*2.4)*.21,decorGroup);leaf.scale.set(.55,1.5,.7);leaf.rotation.z=Math.cos(i*2.4)*.75;leaf.rotation.x=Math.sin(i*2.4)*.65}}else if(decoration==='globe'){cyl(.12,.25,.10,m,0,.05,0,decorGroup);let b=globe(.25,mat(skin.sky,.3,.5),0,.38,0,decorGroup);let ring=mesh(new T.TorusGeometry(.3,.026,8,40),m,0,.38,0,decorGroup);ring.rotation.y=.6;ring.rotation.x=.4;for(let i=0;i<3;i++){let r=mesh(new T.TorusGeometry(.251,.009,5,30),m,0,.38,0,decorGroup);r.rotation.y=i*PI/3}}else{cyl(.17,.22,.09,m,0,.04,0,decorGroup);box(.30,.35,.30,new T.MeshStandardMaterial({color:skin.glow,emissive:skin.glow,emissiveIntensity:.6}),0,.23,0,decorGroup);for(let x of [-.17,.17])for(let z of [-.17,.17])box(.03,.43,.03,m,x,.26,z,decorGroup);cyl(.06,.25,.18,m,0,.48,0,decorGroup,4)}}
 function dispose(node){node.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else if(o.material!==dark&&o.material!==glass)o.material.dispose()}})}
 function rebuild(theme){if(root){scene.remove(root);dispose(root)}root=new T.Group();scene.add(root);skin=theme;interact=[];flames=[];stars=[];decorGroup=null;scene.background=new T.Color(theme.sky).multiplyScalar(.42);scene.fog=new T.FogExp2(scene.background,0.023);
 const wall=mat(theme.wall),floor=mat(theme.floor),wood=mat(theme.wood),brass=mat(theme.metal,.4,.6),accent=mat(theme.accent),trim=mat(new T.Color(theme.wall).multiplyScalar(1.45));
 box(8.8,.33,6.9,dark,0,-.2,0);box(8.5,.16,6.6,floor,0,-.02,0);
 for(let i=0;i<18;i++){let x=-4.05+i*.47;let pl=box(.445,.035,6.48,mat(new T.Color(theme.floor).multiplyScalar(.84+(i%5)*.073)),x,.078,0);pl.receiveShadow=true}
 // Wall built in three segments leaving a true window opening on left rear.
 box(2.1,4.8,.3,wall,-3.2,2.4,-3.15);box(3.3,4.8,.3,wall,2.59,2.4,-3.15);box(2.9,1.05,.3,wall,-.76,.525,-3.15);box(2.9,.65,.3,wall,-.76,4.48,-3.15);
 box(.36,4.8,6.5,wall,-4.24,2.4,0);box(8.55,.12,.38,wood,0,.17,-2.95);box(.4,.12,6.4,wood,-4.02,.17,0);
 for(let i=0;i<3;i++)box(8.5,.085,.42,trim,0,4.55+i*.09,-2.95);
 // Surface resolution and themes are actual independent meshes, not raster scenes.
 for(let iy=0;iy<10;iy++)for(let ix=0;ix<9;ix++){let y=.28+iy*.45,x=-4+ix*.94+(iy%2)*.27;if(x>-.0-2.2&&x<.9&&y>1.05&&y<4.15)continue;if(x>4.1)continue;if(theme.detail==='stone')box(.86,.39,.07,mat(new T.Color(theme.wall).multiplyScalar(.85+((ix*7+iy*3)%7)*.045)),x,y,-2.96);}
 if(theme.detail==='metal'||theme.detail==='lattice'){for(let i=0;i<7;i++){let x=-3.9+i*1.1;if(x<-2.15||x>.85)box(.035,4.35,.05,brass,x,2.45,-2.94)}}
 // Window, overlapping mullions, moon and celestial lights behind the wall.
 const win=g(-.76,2.6,-3.03);box(2.92,.14,.27,brass,0,1.45,0,win);box(2.92,.15,.27,brass,0,-1.45,0,win);for(let x of [-1.45,0,1.45])box(.10,2.9,.18,brass,x,0,0,win);box(2.9,.07,.15,brass,0,0,0,win);let skyPanel=box(2.8,2.78,.09,new T.MeshBasicMaterial({color:theme.sky}),0,0,-.3,win);let lunar=globe(.34,new T.MeshBasicMaterial({color:0xf4e4c9}),.65,.7,-.21,win);lunar.scale.z=.12;for(let i=0;i<32;i++){let x=Math.sin(i*15.8)*1.30,y=Math.cos(i*5.3)*1.27;let o=globe(.013+(i%3)*.006,new T.MeshBasicMaterial({color:0xf7ecce,transparent:true,opacity:.65}),x,y,-.2,win);stars.push(o)}
 // Fireplace modeled with mantle, brick surround and animated flame geometry
 const hearth=g(-2.95,0,-2.35);box(1.77,.18,1.20,trim,0,.18,.13,hearth);box(1.72,.19,.85,wood,0,1.58,0,hearth);box(.32,1.4,.62,trim,-.70,.90,0,hearth);box(.32,1.4,.62,trim,.70,.90,0,hearth);box(1.26,1.28,.13,dark,0,.85,-.28,hearth);for(let i=0;i<5;i++){let log=cyl(.075,.09,.67,mat(0x493123),Math.sin(i*2)*.22,.25+i*.035,.16,hearth,9);log.rotation.z=PI/2;log.rotation.y=i*.8}
 for(let i=0;i<7;i++){let m=new T.MeshBasicMaterial({color:[theme.glow,0xf4be64,0xc74425][i%3],transparent:true,opacity:.83});let f=mesh(new T.ConeGeometry(.12+(i%2)*.035,.45+(i%3)*.13,14),m,(i-3)*.13,.57+((i+1)%2)*.04,.05+(i%3)*.075,hearth);flames.push(f)}
 firelight=new T.PointLight(theme.glow,18,4.7,2);firelight.position.set(0,.70,.54);hearth.add(firelight);
 // Shelf: real volumes, movable books are hit targets.
 let shelf=g(2.77,0,-2.40);box(2.28,3.66,.63,wood,0,1.94,0,shelf);box(2.10,3.39,.10,dark,0,1.94,.34,shelf);for(let y of [.27,1.11,1.95,2.79,3.61])box(2.26,.10,.76,wood,0,y,.08,shelf);
 const colors=[theme.accent,0x98764b,0x576e62,0x8a5740,0x484f78,0x9b8b69];for(let row=0;row<4;row++){let x=-.98;for(let i=0;i<10;i++){let w=.14+(i*3%4)*.018,h=.47+(i*7%5)*.05,y=.35+row*.84+h/2;let book=link(box(w,h,.41,mat(colors[(row+i)%colors.length]),x+w/2,y,.23,shelf),'library'); box(w*.83,.024,.012,brass,x+w/2,y+h*.26,.443,shelf);box(w*.83,.024,.012,brass,x+w/2,y-h*.26,.443,shelf);x+=w+.021}}
 for(let x of [-1.16,1.16])box(.13,3.8,.75,wood,x,1.91,.06,shelf);
 // Tufted chair: separate cushion, padded back, armrests and legs
 let chair=g(-.62,0,.30);chair.rotation.y=-.24;let cushion=mat(theme.accent,.92);box(1.65,.22,1.53,wood,0,.47,0,chair);box(1.48,.28,1.34,cushion,0,.71,.06,chair);box(1.62,1.45,.28,cushion,0,1.28,-.64,chair);for(let x of [-.77,.77]){box(.30,.45,1.36,cushion,x,1.04,0,chair);for(let z of [-.54,.54])cyl(.09,.12,.36,wood,x,.24,z,chair)}for(let x=-.5;x<=.5;x+=.25)for(let y=1.1;y<1.95;y+=.26)globe(.039,brass,x,y,-.48,chair);
 // Side table and independent props.
 let table=g(1.54,0,.21);cyl(.64,.64,.11,wood,0,.98,0,table);cyl(.12,.26,.89,wood,0,.47,0,table);cyl(.42,.48,.08,brass,0,.07,0,table);let mug=cyl(.15,.13,.22,mat(0xe7d0a8),-.19,1.14,.10,table);let handle=mesh(new T.TorusGeometry(.10,.025,8,26),mug.material,-.02,1.14,.10,table);let openBook=g(0,1.04,-.18,table);let paper=mat(0xefe2c6);link(box(.31,.047,.49,paper,-.16,.045,0,openBook),'library');link(box(.31,.047,.49,paper,.16,.045,0,openBook),'library');for(let s of [-1,1])for(let l=0;l<8;l++)box(.20,.002,.010,mat(0x8a7158),s*.16,.07,-.18+l*.045,openBook);
 // Freestanding lamp, rug, writing cabinet.
 lamp(2.15,1.05);let rug=mesh(new T.CylinderGeometry(2.36,2.36,.035,72),mat(theme.accent),.02,.11,.75);rug.scale.z=.72;for(let j=0;j<3;j++){let ring=mesh(new T.TorusGeometry(2.12-j*.12,.025,6,72),brass,.02,.14,.75);ring.rotation.x=PI/2;ring.scale.y=.72}box(1.25,.16,.75,wood,3.0,1.37,-2.34);box(1.12,1.10,.65,wood,3.0,.75,-2.34);for(let i=0;i<3;i++)box(.92,.25,.04,trim,3.0,.43+i*.33,-1.99);link(box(1.22,.11,.68,wood,3.0,1.43,-2.34),'decorate');decor();
 resize();update({lamp:lampOn,decor:decoration,reduced:reduceMotion})
 }
 function resize(){let w=canvas.clientWidth,h=canvas.clientHeight;if(w<2||h<2)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=w/h<.90?46:39;let dist=w/h<.85?1.22:1;camera.position.set(7.8*dist,6.25*dist,10.5*dist);camera.lookAt(0,1.65,-.3);camera.updateProjectionMatrix()}
 const ro=new ResizeObserver(resize);ro.observe(canvas);
 function update(s){lampOn=s.lamp;reduceMotion=s.reduced;if(decoration!==s.decor){decoration=s.decor;if(root&&skin)decor()}if(lamplight)lamplight.intensity=lampOn?13:0}
 function tick(time){let t=time*.001;if(!reduceMotion){for(let i=0;i<flames.length;i++){let f=flames[i];f.scale.y=.8+.23*Math.sin(t*4+i*1.7)+.15*Math.sin(t*8.2+i);f.rotation.z=.13*Math.sin(t*3+i);f.material.opacity=.72+.16*Math.sin(t*2+i)}if(firelight)firelight.intensity=15+3*Math.sin(t*6)+2*Math.sin(t*12);for(let i=0;i<stars.length;i++)stars[i].material.opacity=.38+.35*(1+Math.sin(t*.9+i))/2}else{for(let f of flames){f.scale.y=1;f.rotation.z=0}if(firelight)firelight.intensity=16;}renderer.render(scene,camera);raf=requestAnimationFrame(tick)}
 canvas.addEventListener('pointerup',e=>{let r=canvas.getBoundingClientRect();pointer.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(pointer,camera);let hits=ray.intersectObjects(interact,false);if(hits.length)onAction(hits[0].object.userData.action)});
 raf=requestAnimationFrame(tick);
 return {rebuild,update,destroy(){cancelAnimationFrame(raf);ro.disconnect();if(root)dispose(root);renderer.dispose()},diagnostics(){return {theme:skin?.id,objects:root?.children.length??0,interactive:interact.length,flames:flames.length,webgl:renderer.capabilities.isWebGL2,actors:'blocked-unapproved'}}}
}
