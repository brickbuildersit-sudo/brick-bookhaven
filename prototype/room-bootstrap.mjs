import {DECOR_ASSETS} from './decor-catalog.mjs';
import {ROOM_LAYOUT} from './scene-layout.mjs';
import {createSceneSprites} from './scene-sprites.mjs';
import {createCasementRenderer} from './window-interaction.mjs';
import {createHouseWallRenderer} from './house-wall.mjs';
import {createRoomLibraryRenderer} from './room-library.mjs';

import {roomAssetRefs,loadRoomAssets} from './room-assets.mjs';
const ROOM_ASSET_REFS=roomAssetRefs(ROOM_LAYOUT.telescope.asset,DECOR_ASSETS);
export async function createRoomBootstrap(canvasContext,{assetUrl,libraryImageLoader}={}){
 const art=await loadRoomAssets({refs:ROOM_ASSET_REFS,assetUrl});
 const sprites=createSceneSprites(canvasContext,art);
 const casementRenderer=createCasementRenderer();
 const roomLibrary=await createRoomLibraryRenderer({imageLoader:libraryImageLoader});
 const houseWallRenderer=createHouseWallRenderer(art['backgrounds/room'].im,art['backgrounds/room-wall-clean'].im,art['backgrounds/house-banners'].im);
 return {art,...sprites,casementRenderer,roomLibrary,houseWallRenderer,loaded:ROOM_ASSET_REFS.length};
}
