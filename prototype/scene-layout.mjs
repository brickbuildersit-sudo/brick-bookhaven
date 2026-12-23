// Authored via Godot MCP, saved as the scene, independently loaded with
// Godot and exported through export_layout.gd. Runtime remains offline Canvas.
const response=await fetch(new URL('./scene-layout.json',import.meta.url));
if(!response.ok) throw Error('No se pudo cargar la disposición de la sala');
const layout=await response.json();
if(layout.schema!==1||layout.candle!==false||!layout.telescope.flip||!['chair','telescope','fire'].every(k=>['x','y','height'].every(p=>Number.isFinite(layout[k]?.[p]))&&layout[k].height>0))throw Error('Disposición de escena inválida');
for(const k of ['chair','telescope','fire'])Object.freeze(layout[k]);
export const ROOM_LAYOUT=Object.freeze(layout);
