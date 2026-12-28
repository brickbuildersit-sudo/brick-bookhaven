// LAB build-time only: exact original synthetic source profile, never JS-selected.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const names={packageSuffix:'PACKAGE_SUFFIX',rawSha:'RAW_SHA',directoryDigest:'DIRECTORY_DIGEST',centralDigest:'CENTRAL_DIGEST',fixtureName:'FIXTURE_NAME'};
function java(profile){return 'package lab.bookhaven.logical;\n\n/** Generated default exact synthetic profile; never selected from JS. */\nfinal class LargeComicProfile {\n    private LargeComicProfile(){}\n'+Object.entries(profile).map(([k,v])=>'    static final '+(typeof v==='number'?'int':'String')+' '+(names[k]||k.toUpperCase())+'='+JSON.stringify(v)+';\n').join('')+'}\n';}
function js(profile){return '// Generated default synthetic witness; stage checks exact manifest.\nexport const LARGE_PROFILE=Object.freeze('+JSON.stringify(profile)+');\n';}
export function loadLargeProfile(lab,name='seven'){
 const all=JSON.parse(readFileSync(join(lab,'large-comic-profiles.json'),'utf8'));if(!['seven','hundred','pdf','cbr'].includes(name))throw Error('Unknown synthetic large profile');return {profiles:all,chosen:all[name]};
}
export function stageLargeProfile(lab,out,prototype,name){
 const {profiles,chosen}=loadLargeProfile(lab,name),javaFile=join(out,'src/lab/bookhaven/logical/LargeComicProfile.java'),jsFile=join(prototype,'native-large-profile.mjs');
 if(readFileSync(javaFile,'utf8').replaceAll('\r\n','\n')!==java(profiles.seven)||readFileSync(jsFile,'utf8').replaceAll('\r\n','\n')!==js(profiles.seven))throw Error('Large profile manifest drift');
 writeFileSync(javaFile,java(chosen));writeFileSync(jsFile,js(chosen));writeFileSync(join(out,'large-profile-name'),name);return chosen;
}
