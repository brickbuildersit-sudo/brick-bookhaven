import {readdirSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

// Keep discovery independent of shell globbing, including nested suites on Windows.
export const walkSourceFiles=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(entry=>
  entry.isDirectory()?walkSourceFiles(join(dir,entry.name)):[join(dir,entry.name)]);
export const sourceTestFiles=dir=>walkSourceFiles(dir).filter(file=>file.endsWith('.test.mjs')&&lstatSync(file).isFile()).sort();

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const files=sourceTestFiles('tests');
  if(!files.length)throw Error('App test suite must exist');
  const result=spawnSync(process.execPath,['--test',...files],{stdio:'inherit'});
  if(result.error)throw result.error;
  process.exitCode=result.status??1;
}
