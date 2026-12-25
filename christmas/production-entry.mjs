// Composición del Worker desplegado; auth, bindings y assets privados se inyectan fuera de Git.
import {createPrivateUpdates} from './private-updates.mjs';
import {createGiftRouter} from './gift-router.mjs';
import {CHRISTMAS_RELEASE} from './clock.mjs';
export function createProductionRouter(options){
 const config={release:CHRISTMAS_RELEASE,...options};
 const updates=createPrivateUpdates({...config,previewOnly:false});
 const gift=createGiftRouter(config);
 return async(req,env,ctx)=>await updates(req,env)||gift(req,env,ctx);
}
