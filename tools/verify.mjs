import {spawnSync} from 'node:child_process';
import {existsSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join,delimiter} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {sourceTestFiles,walkSourceFiles as walk} from './source-test-files.mjs';
const cwd=process.cwd();
const localComplexityBase=process.env.BOOKHAVEN_COMPLEXITY_BASE;
assert.ok(!localComplexityBase||(!process.env.CI&&localComplexityBase==='1dbf707400127a0253231a62a6f8eb84ab77cfdd'),'Complexity baseline override is restricted to the exact local audited source anchor');
const androidToolchain=process.env.BOOKHAVEN_ANDROID_TOOLCHAIN;
const androidRequired=process.env.BOOKHAVEN_REQUIRE_ANDROID_TOOLCHAIN;
assert.ok(androidRequired===undefined||androidRequired==='1','Invalid Android toolchain requirement');
assert.ok(!androidRequired||androidToolchain,'Required pinned Android toolchain path is missing');
const run=(title,cmd,args,{capture=false}={})=>{
 console.log('\n=== '+title+' ===');
 const result=spawnSync(cmd,args,{cwd,encoding:'utf8',stdio:capture?'pipe':'inherit',maxBuffer:16*1024*1024});
 if(result.error||result.status!==0){if(capture)console.error(result.stderr,result.stdout);throw result.error||Error(title+' failed: '+result.status);}
 return result.stdout;
};
const app=sourceTestFiles('tests');
const worker=sourceTestFiles('christmas/tests');
assert.ok(app.length&&worker.length,'Both test suites must exist');
run('App & Worker tests',process.execPath,['--test',...app,...worker,'android-build/tests/g17-hostile-zip.test.mjs','android-build/tests/g17-bridge-caller-model.test.mjs','labs/native-durable-media/game-vertical/serial-transport.test.mjs','labs/native-durable-media/game-vertical/native-activation-receipt.test.mjs','labs/native-durable-media/game-vertical/native-drive-facade.test.mjs']);
run('ESLint (existing debt reported, parse/unreachable errors block)',process.execPath,['node_modules/eslint/bin/eslint.js','prototype','christmas','backend']);
run('JavaScript complexity debt gate',process.execPath,['tools/complexity-js.mjs','.','docs/complexity-debt-js.json']);
const complexityPython=process.env.BOOKHAVEN_COMPLEXITY_PYTHON;
if(complexityPython){
 run('Java complexity debt gate',complexityPython,['tools/complexity-java.py','.','docs/complexity-debt-java.json']);
}else if(process.env.CI){
 const deps=mkdtempSync(join(tmpdir(),'bookhaven-complexity-'));
 try{
  run('Pinned complexity analyzer','python3',['-m','pip','install','--only-binary=:all:','--require-hashes','--target',deps,'-r','tools/complexity-requirements.txt']);
  run('Java complexity debt gate','python3',['-c','import runpy,sys; sys.path.insert(0,sys.argv.pop(1)); sys.argv=sys.argv[1:]; runpy.run_path(sys.argv[0],run_name="__main__")',deps,'tools/complexity-java.py','.','docs/complexity-debt-java.json']);
 }finally{rmSync(deps,{recursive:true,force:true});}
}else{
 throw Error('Set BOOKHAVEN_COMPLEXITY_PYTHON to the Python executable with pinned Lizard 1.26.2 dependencies before running the complete source gate.');
}
if(localComplexityBase){
 const baseline=mkdtempSync(join(tmpdir(),'bookhaven-complexity-base-'));
 try{
  assert.equal(run('Exact local complexity base','git',['cat-file','-t',localComplexityBase],{capture:true}).trim(),'commit');
  for(const lang of ['js','java']){
   const path='docs/complexity-debt-'+lang+'.json';
   const previous=join(baseline,lang+'.json');
   writeFileSync(previous,run('Read exact audited complexity baseline '+lang,'git',['show',localComplexityBase+':'+path],{capture:true}),{flag:'wx'});
   run('Monotonic complexity budget '+lang,process.execPath,['tools/complexity-budget.mjs',previous,path]);
  }
 }finally{rmSync(baseline,{recursive:true,force:true});}
}else run('Monotonic complexity budget',process.execPath,['tools/complexity-budget.mjs','--git-parent']);
run('SQLite exact streaming owner contract',complexityPython||'python3',['labs/native-durable-media/logical/normalized/tests/sqlite_source_owner_contract.py']);
const {ESLint}=await import('eslint');
const boundaryLint=new ESLint({cwd});
for(const [filePath,source] of [['prototype/library-screen.mjs','localStorage.setItem("example","x"); navigation.resolve({});'],['prototype/library-import-workflow.mjs','document.createElement("div"); fetch("/external");']]){
 const [result]=await boundaryLint.lintText(source,{filePath});
 assert.ok(result.messages.filter(m=>m.severity===2).length>=2,'Architecture forbidden-access negative fixture did not fail: '+filePath);
}
console.log('Architecture: direct IO/domain DOM and UI persistent entity access rejected');
run('JSDoc contract type checks',process.execPath,['node_modules/typescript/bin/tsc','--allowJs','--checkJs','--noEmit','--strict','--target','ES2022','--module','NodeNext','prototype/library-use-cases.mjs','prototype/library-download-use-case.mjs','prototype/library-import-workflow.mjs','prototype/library-management.mjs','prototype/reader-document.mjs','prototype/reader-pagination.mjs','prototype/reader-session.mjs','prototype/graphic-reader-session.mjs','prototype/graphic-document-session.mjs','prototype/prepared-page-session.mjs','prototype/reader-narration-controller.mjs','prototype/source-page-turn.mjs','prototype/actor-layer-compositor.mjs','prototype/room-audio-director.mjs']);
const graph=JSON.parse(run('Architecture graph',process.execPath,['node_modules/dependency-cruiser/bin/dependency-cruiser.mjs','--no-config','--output-type','json','--include-only','^(prototype|christmas|backend)/','--do-not-follow','prototype/vendor','prototype','christmas','backend'],{capture:true}));
const modules=graph.modules??[];
assert.ok(modules.length>50,'Unexpectedly incomplete dependency graph');
for(const m of modules){for(const d of m.dependencies||[]){
 assert.ok(!d.circular,'Cyclic dependency: '+m.source+' -> '+d.resolved);
 if(d.couldNotResolve&&d.module.startsWith('.'))assert.ok(d.module.includes('/vendor/'),'Unresolved internal module: '+m.source+' -> '+d.module);
 const pure=['prototype/shelf-storage.mjs','prototype/library-batch.mjs','prototype/library-local-selection.mjs','prototype/library-import.mjs','prototype/pdf-preparation-state.mjs','prototype/book-formats.mjs','prototype/library-catalog-r49.mjs','prototype/library-navigation.mjs','prototype/library-selectors.mjs','prototype/shelf-organization.mjs','prototype/actor-route-plan.mjs','prototype/book-identity.mjs','prototype/content-fingerprint.mjs','prototype/reader-records.mjs','prototype/reader-document.mjs','prototype/voice-policy.mjs','prototype/library-use-cases.mjs','prototype/library-download-use-case.mjs','prototype/library-import-workflow.mjs','prototype/library-management.mjs','prototype/reader-document.mjs','prototype/reader-pagination.mjs','prototype/reader-session.mjs','prototype/graphic-reader-session.mjs','prototype/graphic-document-session.mjs','prototype/prepared-page-session.mjs','prototype/reader-narration-controller.mjs','prototype/reader-narration-policy.mjs','prototype/source-page-turn.mjs','prototype/actor-layer-compositor.mjs','prototype/actor-blend-director.mjs','prototype/book-hydrator.mjs','prototype/pack-manifest.mjs','prototype/library-progress-model.mjs','prototype/room-audio-director.mjs'];
 if(pure.includes(m.source)&&d.resolved?.startsWith('prototype/'))assert.ok(pure.includes(d.resolved),'Pure domain module imports a platform module: '+m.source);
 const boundaries={
  'prototype/native-transcript-contract.mjs':[],
  'prototype/native-transcript-migration.mjs':['prototype/local-books.mjs', 'prototype/native-transcript-contract.mjs', 'prototype/pdf-audio.mjs'],
  'prototype/native-transcript-port.mjs':['prototype/local-books.mjs', 'prototype/native-transcript-prepared.mjs', 'prototype/native-transcript-session.mjs', 'prototype/native-transcript-store.mjs'],
  'prototype/native-transcript-prepared.mjs':['prototype/native-transcript-contract.mjs', 'prototype/reader-document.mjs'],
  'prototype/native-transcript-session.mjs':['prototype/local-books.mjs', 'prototype/native-transcript-contract.mjs'],
  'prototype/native-transcript-store.mjs':['prototype/local-books.mjs', 'prototype/native-transcript-contract.mjs', 'prototype/pdf-audio.mjs'],
  'prototype/product-catalog-migration.mjs':['prototype/assigned-covers.mjs', 'prototype/book-content.mjs', 'prototype/book-identity.mjs', 'prototype/comic-library.mjs', 'prototype/library-catalog-r49.mjs', 'prototype/pdf-library.mjs', 'prototype/product-derived-media.mjs', 'prototype/product-sha256-stream.mjs', 'prototype/reader-records.mjs', 'prototype/shelf-storage.mjs'],
  'prototype/product-catalog-port.mjs':[],
  'prototype/product-catalog-recovery.mjs':[],
  'prototype/product-catalog-repository.mjs':['prototype/comic-library.mjs', 'prototype/local-books.mjs', 'prototype/product-catalog-migration.mjs', 'prototype/product-cbr-reader.mjs', 'prototype/product-derived-media.mjs', 'prototype/product-sha256-stream.mjs'],
  'prototype/product-catalog-startup.mjs':['prototype/native-transcript-migration.mjs', 'prototype/product-catalog-migration.mjs', 'prototype/product-catalog-recovery.mjs', 'prototype/product-catalog-repository.mjs'],
  'prototype/product-cbr-reader.mjs':['prototype/product-sha256-stream.mjs'],
  'prototype/product-derived-media.mjs':['prototype/product-sha256-stream.mjs'],
  'prototype/product-library-bootstrap.mjs':['prototype/product-catalog-port.mjs'],
  // Verified derived page source and leaf cover normalization are explicit adapter dependencies.
  'prototype/product-native-cover-loader.mjs':['prototype/book-covers.mjs','prototype/cover-processing.mjs','prototype/product-derived-media.mjs'],
  'prototype/product-native-library-ui.mjs':[],
  'prototype/product-native-reader-storage.mjs':['prototype/reader-storage-port.mjs'],
  'prototype/product-sha256-stream.mjs':[],
  'prototype/room-assets.mjs':['prototype/scene-sprites.mjs'],
   'prototype/actor-director.mjs':['prototype/contact-r47.mjs','prototype/actor-route-plan.mjs','prototype/locomotion.mjs','prototype/actor-polish.mjs','prototype/scene-world.mjs'],
   'prototype/room-renderer.mjs':['prototype/actor-director.mjs','prototype/actor-layer-compositor.mjs','prototype/actor-blend-director.mjs','prototype/scene-effects.mjs','prototype/flame-field.mjs','prototype/window-sky.mjs','prototype/window-interaction.mjs','prototype/actor-polish.mjs','prototype/scene-world.mjs','prototype/room-visual-policy.mjs'],
   'prototype/room-hit-test.mjs':['prototype/actor-director.mjs','prototype/actor-polish.mjs','prototype/room-visual-policy.mjs','prototype/scene-world.mjs'],
   'prototype/room-actions.mjs':['prototype/decor-catalog.mjs','prototype/actor-polish.mjs','prototype/scene-world.mjs'],
   'prototype/room-visual-policy.mjs':[],
  'prototype/room-bootstrap.mjs':['prototype/decor-catalog.mjs','prototype/scene-layout.mjs','prototype/scene-sprites.mjs','prototype/window-interaction.mjs','prototype/house-wall.mjs','prototype/room-library.mjs','prototype/room-assets.mjs'],
  'prototype/library-progress-view.mjs':['prototype/library-progress-model.mjs'],
  'prototype/library-navigation.mjs':['prototype/library-catalog-r49.mjs','prototype/library-selectors.mjs'],
  'prototype/library-import-workflow.mjs':['prototype/library-download-use-case.mjs'],
  'prototype/library-management.mjs':[],
  'prototype/library-screen.mjs':['prototype/library-local-selection.mjs','prototype/library-progress-view.mjs','prototype/physical-shelf.mjs','prototype/library-catalog-r49.mjs','prototype/library-drive-dialog-r49.mjs','prototype/library-organize-r495.mjs','prototype/radial-icons.mjs'],
  'prototype/reader-panes.mjs':['prototype/reader-document.mjs'],
  'prototype/reader-session.mjs':['prototype/reader-pagination.mjs'],
  'prototype/graphic-reader-session.mjs':[],
   'prototype/reader-accessibility-controls.mjs':['prototype/radial-icons.mjs'],
   'prototype/comic-reader.mjs':['prototype/graphic-document-session.mjs','prototype/graphic-page-turn.mjs','prototype/graphic-reader-gestures.mjs','prototype/graphic-reader-surface.mjs','prototype/graphic-reader-session.mjs','prototype/sound-mixer.mjs','prototype/radial-icons.mjs','prototype/graphic-document-platform.mjs','prototype/reader-storage-port.mjs','prototype/reader-page-turn.mjs','prototype/context-hints.mjs','prototype/reader-accessibility-controls.mjs'],
   'prototype/reader-v2.mjs':['prototype/source-page-turn.mjs','prototype/text-reader-gestures.mjs','prototype/reader-narration-controller.mjs','prototype/reader-panes.mjs','prototype/text-reader-surface.mjs','prototype/reader-session.mjs','prototype/book-identity.mjs','prototype/reader-storage-port.mjs','prototype/sound-mixer.mjs','prototype/radial-icons.mjs','prototype/reader-document.mjs','prototype/reader-narration-policy.mjs','prototype/reader-media-platform.mjs','prototype/voice-policy.mjs','prototype/reader-page-turn.mjs','prototype/context-hints.mjs','prototype/reader-accessibility-controls.mjs'],
   'prototype/graphic-document-session.mjs':[],
   'prototype/prepared-page-session.mjs':[],
   'prototype/pdf-prepared-reader.mjs':['prototype/graphic-document-platform.mjs','prototype/reader-v2.mjs','prototype/reader-document.mjs','prototype/prepared-page-session.mjs'],
   'prototype/reader-storage-port.mjs':['prototype/reader-records.mjs'],
   'prototype/reader-media-platform.mjs':['prototype/reader-narrator.mjs','prototype/voice-policy.mjs','prototype/reader-speech-port.mjs'],
   'prototype/reader-speech-port.mjs':[],
   'prototype/drive-window-port.mjs':[],
   'prototype/drive-opfs-stage.mjs':[],
   'prototype/graphic-document-platform.mjs':['prototype/comic-library.mjs','prototype/pdf-library.mjs','prototype/local-books.mjs','prototype/pdf-audio.mjs'],
  'prototype/reader-narration-controller.mjs':[],
  'prototype/reader-narration-policy.mjs':['prototype/reader-document.mjs','prototype/voice-policy.mjs'],
  'prototype/source-page-turn.mjs':[],
  'prototype/text-reader-surface.mjs':['prototype/reader-pagination.mjs','prototype/reader-document.mjs','prototype/reader-ink.mjs'],
  'prototype/text-reader-gestures.mjs':[],
   'prototype/graphic-reader-surface.mjs':['prototype/comic-panels.mjs'],
   'prototype/graphic-reader-gestures.mjs':[],
   'prototype/graphic-page-turn.mjs':[],
 };
 if(Object.hasOwn(boundaries,m.source)&&d.resolved?.startsWith('prototype/'))assert.ok(boundaries[m.source].includes(d.resolved),'Undeclared boundary dependency: '+m.source+' -> '+d.resolved);
 if(m.source.startsWith('backend/')||m.source.startsWith('christmas/'))assert.ok(!d.resolved?.startsWith('prototype/'),'Worker must not depend on mobile UI');
}}
console.log('Architecture: '+modules.length+' modules, no cyclic or unresolved first-party edges in scope');
run('Quality matrix evidence (not promotion approval)',process.execPath,['tools/quality-gate.mjs']);
run('Selected vendor integrity (optional private runtime input)',process.execPath,['tools/verify-vendor-runtime.mjs']);
run('Browser update UI (synthetic bridge; not Android installation)',process.execPath,['android-build/tests/r50-update-browser.cjs']);
run('Catalog selection UI and download command',process.execPath,['android-build/tests/library-download-dialog-browser.cjs']);
run('Catalog network and explicit data consent UI (synthetic)',process.execPath,['android-build/tests/g12-catalog-policy-browser.cjs',cwd,cwd,'--candidate-only']);
run('Sound settings and narration gain projection (synthetic native command)',process.execPath,['android-build/tests/g12-sound-settings-browser.cjs',cwd,cwd,'--candidate-only']);
run('Updater status and failure recovery UI (synthetic native command)',process.execPath,['android-build/tests/g12-updater-states-browser.cjs',cwd,cwd,'--candidate-only']);
run('Actual shelf presentation controls (synthetic art)',process.execPath,['android-build/tests/library-shelf-presentation-browser.cjs']);
run('Library cross-context mutation and owner close',process.execPath,['android-build/tests/library-mutation-browser.cjs']);
run('Accessibility keyboard and real touch (synthetic actual game)',process.execPath,['android-build/tests/g13-accessibility-browser.cjs']);
const responsiveEvidence=mkdtempSync(join(tmpdir(),'bookhaven-g13-responsive-'));
try{
 run('Accessibility responsive reader keyboard and font (synthetic actual game)',process.execPath,['android-build/tests/g13-responsive-reader.cjs',join(responsiveEvidence,'unused-baseline'),cwd,join(responsiveEvidence,'evidence'),'--candidate-only']);
}finally{rmSync(responsiveEvidence,{recursive:true,force:true});}
run('Reader semantic actions, AX content and compact geometry (synthetic actual reader)',process.execPath,['android-build/tests/g13-accessible-controls-browser.cjs']);
run('Reader pane lifecycle (real reader, synthetic document)',process.execPath,['android-build/tests/reader-panes-browser.cjs']);
run('Text reader session: fixed source and speech events',process.execPath,['android-build/tests/reader-session-browser.cjs']);
run('Graphical reader session: actual local image pages',process.execPath,['android-build/tests/graphic-reader-session-browser.cjs']);
run('EPUB exact range source and hostile ZIP (synthetic browser)',process.execPath,['tests/epub-range-source-browser.cjs']);
run('Original pack runtime lab (no production registration)',process.execPath,['android-build/tests/pack-runtime-lab-browser.cjs']);
run('Original pack engine manifest and fallback (synthetic actual renderer)',process.execPath,['android-build/tests/pack-engine-manifest-lab.cjs']);
run('Original pack selection at actual game entry (synthetic release)',process.execPath,['android-build/tests/pack-game-entry-browser.cjs']);
run('Pinned Android classpath validation negative controls',complexityPython||'python3',['-B','tools/test-android-verify-classpath.py']);
const nativeDir=mkdtempSync(join(tmpdir(),'bookhaven-java-'));
try{
 const nativeFiles=['android-build/src/org/brick/bookhaven/r13/WebAssetPolicy.java','android-build/tests/WebAssetPolicyTest.java','android-build/src/org/brick/bookhaven/r13/UpdateCompletionBus.java','android-build/src/org/brick/bookhaven/r13/UpdateReturnPolicy.java','android-build/tests/G17UpdateChannelTest.java','labs/native-durable-media/vertical/src/lab/bookhaven/logical/SelectedSourceBroker.java','labs/native-durable-media/game-vertical/SelectedSourceBrokerTest.java','labs/native-durable-media/vertical/src/lab/bookhaven/logical/SourceTickets.java','labs/native-durable-media/vertical/tests/SourceTicketsTest.java','labs/native-durable-media/game-vertical/BoundedRangeInput.java','labs/native-durable-media/game-vertical/WebViewRangeInput.java','labs/native-durable-media/game-vertical/RangeLease.java','labs/native-durable-media/game-vertical/RangeLeaseTest.java','labs/native-durable-media/vertical/src/lab/bookhaven/logical/LegacyUpload.java','labs/native-durable-media/vertical/tests/LegacyUploadTest.java','labs/native-durable-media/src/lab/bookhaven/MediaLab.java','labs/native-durable-media/src/lab/bookhaven/GenerationLease.java','labs/native-durable-media/src/lab/bookhaven/LogicalOperationLock.java','labs/native-durable-media/tests/AuthorityLocksTest.java','labs/native-durable-media/tests/CollectedHealthTest.java','labs/native-durable-media/logical/src/lab/bookhaven/logical/SourceProof.java','labs/native-durable-media/logical/tests/SourceProofTest.java','labs/native-durable-media/logical/src/lab/bookhaven/logical/VerifiedRangeReader.java','labs/native-durable-media/logical/tests/VerifiedRangeReaderTest.java','labs/native-durable-media/logical/src/lab/bookhaven/logical/SourceRangeSession.java','labs/native-durable-media/logical/src/lab/bookhaven/logical/SelectedRangeSession.java','labs/native-durable-media/logical/tests/SelectedRangeSessionTest.java','labs/native-durable-media/logical/tests/SourceRangeSessionTest.java','labs/native-durable-media/logical/src/lab/bookhaven/logical/LogicalRepository.java','labs/native-durable-media/logical/src/lab/bookhaven/logical/Codec.java','labs/native-durable-media/logical/src/lab/bookhaven/logical/ProfileLimits.java','labs/native-durable-media/logical/src/lab/bookhaven/logical/CommandFacade.java','labs/native-durable-media/logical/tests/LogicalRepositoryTest.java','labs/native-durable-media/logical/normalized/src/lab/bookhaven/logical/NormalizedSchema.java','labs/native-durable-media/logical/normalized/tests/LegacyRepresentationTest.java'];
 // Pure-JVM SAF owner and cancellation contracts also run without Android toolchain opt-in.
 const pickerContracts=['ProductPickerAcquisition','ProductPickerMetadata','ProductPickerResultGate'];
 nativeFiles.push(...pickerContracts.flatMap(name=>['android-build/src/org/brick/bookhaven/r13/'+name+'.java','android-build/tests/'+name+'Test.java']));
 const javac=spawnSync('javac',['-version'],{encoding:'utf8'});
 const toolchain=androidToolchain?JSON.parse(run('Pinned offline Android SDK35/ECJ and full Maven closure',complexityPython||'python3',['tools/android-verify-classpath.py',androidToolchain,join(nativeDir,'verified-classpath')],{capture:true})):null;
 const ecj=toolchain?.ecj||'android-build/toolchain/ecj-3.40.0.jar';
 if(javac.status===0){run('Native boundary policy compile','javac',['-d',nativeDir,...nativeFiles]);run('Native boundary policy assertions','java',['-ea','-cp',nativeDir,'org.brick.bookhaven.r13.WebAssetPolicyTest']);}
 else if(existsSync(ecj)){run('Native boundary policy compile (ECJ)','java',['-jar',ecj,'-8','-proc:none','-d',nativeDir,...nativeFiles]);run('Native boundary policy assertions','java',['-ea','-cp',nativeDir,'org.brick.bookhaven.r13.WebAssetPolicyTest']);}
 else if(androidRequired||process.env.CI)throw Error('Required Java compiler unavailable');
 else console.log('NOT_RUN: Java policy assertions, no compiler in this environment');
 if(javac.status===0||existsSync(ecj)){
  for(const name of pickerContracts)run('Native SAF pure-JVM contract: '+name,'java',['-ea','-cp',nativeDir,'org.brick.bookhaven.r13.'+name+'Test']);
  run('Native private installer completion routing', 'java',['-ea','-cp',nativeDir,'org.brick.bookhaven.r13.G17UpdateChannelTest']);
  run('Synthetic selected-source broker owner and expiry', 'java',['-ea','-cp',nativeDir,'lab.bookhaven.logical.SelectedSourceBrokerTest']);
  run('Synthetic source ticket admission', 'java',['-ea','-cp',nativeDir,'lab.bookhaven.logical.SourceTicketsTest']);
  run('Synthetic range lease lifecycle', 'java',['-ea','-cp',nativeDir,'org.brick.bookhaven.r13.RangeLeaseTest']);
  run('Native streaming source fingerprint','java',['-Xmx32m','-cp',nativeDir,'lab.bookhaven.logical.SourceProofTest']);
  run('Native verified source range lifecycle','java',['-Xmx32m','-cp',nativeDir,'lab.bookhaven.logical.VerifiedRangeReaderTest']);
  run('Native exact one-use source range grant','java',['-Xmx32m','-cp',nativeDir,'lab.bookhaven.logical.SourceRangeSessionTest']);
  run('Native selected descriptor transfer','java',['-Xmx32m','-ea','-cp',nativeDir,'lab.bookhaven.logical.SelectedRangeSessionTest']);
  run('Synthetic legacy representation contract', 'java',['-ea','-cp',nativeDir,'lab.bookhaven.logical.LegacyRepresentationTest']);
  run('Synthetic legacy chunk admission', 'java',['-ea','-cp',nativeDir,'lab.bookhaven.logical.LegacyUploadTest']);
  run('Collected versus missing generation health','java',['-ea','-cp',nativeDir,'lab.bookhaven.CollectedHealthTest']);
   run('Cross-process logical authority and generation leases','java',['-ea','-cp',nativeDir,'lab.bookhaven.AuthorityLocksTest']);
   run('Synthetic repository receipt, retirement and shared reference model', 'java',['-ea','-cp',nativeDir,'lab.bookhaven.logical.LogicalRepositoryTest']);
 }
 // Separate output from legacy/lab model assertions: actual canonical class names can never be shadowed by lab classes.
 if(toolchain){
  const canonicalDir=join(nativeDir,'canonical');
  const sources=walk('android-build/src').filter(file=>file.endsWith('.java')).sort();
  const orgTests=[
   'UpdateBridgeTest','NativeReadingBridgeTest','PreviewRangeTest','G17NativeBoundaryTest','DriveReadGrantTest',
   'ProductCatalogFrameTest','ProductPickerResultGateTest','ProductPickerMetadataTest','ProductPickerAcquisitionTest','ProductNavigationEpochTest','RoomMusicControllerTest','WavValidatorTest',
   'OriginalDriveClientTest','OriginalDrivePreviewTest','OriginalDriveRangeTest','OriginalDriveV2Test','ProductDriveWindowSessionTest','ProductDriveTransferProtocolTest','ReaderOwnerTest',
  ].map(name=>['android-build/tests/'+name+'.java','org.brick.bookhaven.r13.'+name]).concat([['android-build/tests/ProductCbrPipeReaderTest.java','lab.bookhaven.cbr.ProductCbrPipeReaderTest']]);
  const protocolTests=[
   ['ProductUpdateProtocolTest.java','ProductUpdateProtocolTest'],
   ['next-drive-catalog/ProductDriveCatalogProtocolTest.java','ProductDriveCatalogProtocolTest'],
   ['next-room-music/ProductRoomMusicProtocolTest.java','ProductRoomMusicProtocolTest'],
   ['next-room-music/RoomMusicObservationTest.java','RoomMusicObservationTest'],
   ['next-speech/ProductSpeechProtocolTest.java','ProductSpeechProtocolTest'],
   ['next-speech/ProductSpeechSessionTest.java','ProductSpeechSessionTest'],
  ].map(([path,name])=>['labs/g17-product-update-cut/'+path,'org.brick.bookhaven.r13.'+name]);
  const logicalTests=['LogicalRepositoryTest','ProductImportMatchTest','CbrPackAuthorityTest','CbzPngAdmissionTest','CoreValidationParityTest','GenericZipVisitorTest','NativeCbzAdmissionTaskTest']
   .map(name=>['labs/native-durable-media/logical/tests/'+name+'.java','lab.bookhaven.logical.'+name]);
  const canonicalTests=[...orgTests,...protocolTests,...logicalTests];
  run('Compile actual canonical Android source (pinned ECJ SDK35 + Maven)', 'java',['-jar',ecj,'-8','-proc:none','-classpath',toolchain.classpath,'-d',canonicalDir,...sources]);
  run('Compile Android-linked JVM contracts against canonical classes', 'java',['-jar',ecj,'-8','-proc:none','-classpath',canonicalDir+delimiter+toolchain.classpath,'-d',canonicalDir,...[...orgTests,...protocolTests].map(([path])=>path)]);
  run('Compile host logical contracts against canonical classes (JDK modules only)', 'java',['-jar',ecj,'-17','-proc:none','-classpath',canonicalDir,'-d',canonicalDir,...logicalTests.map(([path])=>path)]);
  const fixture=join(nativeDir,'synthetic-cbz110.cbz');
  const cbz=JSON.parse(run('Generate deterministic 110-page synthetic CBZ',process.execPath,['labs/rar-only-wasm/make-cbz-high-count-fixture.mjs',fixture],{capture:true}));
  assert.equal(cbz.sha256,'a9e71689f1fc509a7d72d566a0fc0959872f75ac9dad3b60bb0ab9bca366fe8e');
  assert.equal(cbz.size,73805267);assert.equal(cbz.pages,110);
  for(const [,name] of canonicalTests){
   const args=name.endsWith('.CbzPngAdmissionTest')||name.endsWith('.NativeCbzAdmissionTaskTest')?[fixture]:[];
   run('Canonical JVM contract: '+name,'java',['-ea','-Djava.awt.headless=true','-Djava.io.tmpdir='+nativeDir,'-Xmx256m','-cp',canonicalDir+delimiter+toolchain.classpath,name,...args]);
  }
 }else{
  const sdk='android-build/toolchain/android-35/android.jar';
  if(existsSync(ecj)&&existsSync(sdk))throw Error('Use BOOKHAVEN_ANDROID_TOOLCHAIN with verified full SDK35/ECJ/Maven closure for canonical Android compile');
  console.log('NOT_RUN: canonical Android compilation/tests; pinned Android toolchain not opted in');
 }
}finally{rmSync(nativeDir,{recursive:true,force:true});}
console.log('NOT_RUN: physical Android, native update installation, private visual assets, real Drive, performance and penetration testing.');
console.log('VERIFIED: completed local source checks; see explicit NOT_RUN scopes, without deploy/release.');
