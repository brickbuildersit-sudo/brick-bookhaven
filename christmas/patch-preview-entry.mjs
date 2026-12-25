// v77 additive entry wrapper. Never replace the original router or gift module.
export function patchPreviewEntry(original){
 const anchor="import {createGiftRouter",tail="export default {fetch:router};";
 if(typeof original!=='string'||original.split(anchor).length!==2||original.split(tail).length!==2||original.includes("createPrivateUpdates"))throw Error('Entry drift — refuse patch');
 return original.replace(anchor,"import {createPrivateUpdates} from './private-updates.mjs';\nimport {CHRISTMAS_RELEASE} from './clock.mjs';\n"+anchor).replace(tail,"const updates=createPrivateUpdates({available,session,config,authorize,release:CHRISTMAS_RELEASE,previewOnly:true});\nexport default {async fetch(request,env,ctx){const result=await updates(request,env);return result||router(request,env,ctx);}};");
}
