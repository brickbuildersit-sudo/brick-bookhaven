export default [
  {ignores:['**/vendor/**','**/qa/**','**/tests/**','**/node_modules/**']},
  {files:['prototype/**/*.mjs','christmas/*.mjs','backend/*.mjs'],
    languageOptions:{ecmaVersion:'latest',sourceType:'module'},
    rules:{'no-unreachable':'error','no-unused-vars':'warn',
      complexity:['warn',15], 'max-lines':['warn',{max:500,skipBlankLines:true,skipComments:true}],
      'max-lines-per-function':['warn',{max:100,skipBlankLines:true,skipComments:true}]}},
  {files:['prototype/library-screen.mjs','prototype/library-import-workflow.mjs','prototype/library-management.mjs','prototype/library-navigation.mjs','prototype/reader-session.mjs','prototype/graphic-reader-session.mjs','prototype/reader-narration-controller.mjs','prototype/source-page-turn.mjs','prototype/graphic-reader-surface.mjs','prototype/graphic-reader-gestures.mjs','prototype/graphic-page-turn.mjs','prototype/graphic-document-session.mjs','prototype/reader-v2.mjs','prototype/comic-reader.mjs','prototype/pdf-prepared-reader.mjs'],
   rules:{'no-restricted-globals':['error','localStorage','sessionStorage','indexedDB','fetch','XMLHttpRequest','BookhavenAndroid'],
    'no-restricted-syntax':['error',
     {selector:"MemberExpression[object.name=/^(window|globalThis)$/][property.name=/^(localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|BookhavenAndroid)$/]",message:'Use injected library ports, not direct platform IO.'},
     {selector:"MemberExpression[object.name=/^(window|globalThis)$/][computed=true][property.value=/^(localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|BookhavenAndroid)$/]",message:'Use injected library ports, not direct platform IO.'}]}},
  {files:['prototype/library-screen.mjs'],rules:{'no-restricted-syntax':['error',
    {selector:"MemberExpression[object.name=/^(window|globalThis)$/][property.name=/^(localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|BookhavenAndroid)$/]",message:'Use injected library ports, not direct platform IO.'},
    {selector:"MemberExpression[object.name=/^(window|globalThis)$/][computed=true][property.value=/^(localStorage|sessionStorage|indexedDB|fetch|XMLHttpRequest|BookhavenAndroid)$/]",message:'Use injected library ports, not direct platform IO.'},
    {selector:"MemberExpression[object.name='navigation'][property.name=/^(resolve|navigate|importedItem)$/]",message:'UI receives navigation view commands, not persistent entities or orchestration.'}]}},
  {files:['prototype/library-import-workflow.mjs','prototype/library-management.mjs','prototype/library-navigation.mjs','prototype/reader-session.mjs','prototype/graphic-reader-session.mjs','prototype/graphic-document-session.mjs','prototype/reader-narration-controller.mjs','prototype/prepared-page-session.mjs','prototype/actor-director.mjs'],
   rules:{'no-restricted-globals':['error','document','window','localStorage','sessionStorage','indexedDB','fetch','XMLHttpRequest','BookhavenAndroid']}}
];
