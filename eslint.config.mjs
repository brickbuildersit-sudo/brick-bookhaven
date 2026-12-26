export default [
  {ignores:['**/vendor/**','**/qa/**','**/tests/**','**/node_modules/**']},
  {files:['prototype/**/*.mjs','christmas/*.mjs','backend/*.mjs'],
    languageOptions:{ecmaVersion:'latest',sourceType:'module'},
    rules:{'no-unreachable':'error','no-unused-vars':'warn',
      complexity:['warn',15], 'max-lines':['warn',{max:500,skipBlankLines:true,skipComments:true}],
      'max-lines-per-function':['warn',{max:100,skipBlankLines:true,skipComments:true}]}}
];
