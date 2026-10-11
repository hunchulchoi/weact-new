// @vitest-environment node
import {existsSync,readdirSync,readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect,it} from 'vitest';

const server=resolve(dirname(fileURLToPath(import.meta.url)),'../src/server');
const runtime=resolve(dirname(fileURLToPath(import.meta.url)),'../src');
const retired=[
 'wordpress-source.ts','config.ts','source-session.ts','cms-request-body.ts',
 'animal-source.ts','animal-name-source.ts','animal-state-source.ts',
 'animal-history-http.ts','animal-name-http.ts','animal-state-http.ts',
 'client-management-route.ts','client-management-http.ts','client-accounts-source.ts','client-permissions-source.ts',
 'content-preview-http.ts','content-preview-source.ts','link-metadata-http.ts','link-metadata-service.ts','logout-http.ts',
];

function runtimeSources(directory:string):string[]{
 return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{
  const path=resolve(directory,entry.name);
  if(entry.isDirectory())return runtimeSources(path);
  return /\.(?:[cm]?[jt]sx?)$/.test(entry.name)?[path]:[];
 });
}

const retiredUpstreamPatterns=[
 /\b(?:WORDPRESS|WP)_API_(?:BASE_)?URL\b/i,
 /\bWEACT_API_BASE_URL\b/i,
 /\/wp-json\/wp\/v\d+(?:\/|\b)/i,
];

function retiredUpstreamReferences(source:string):string[]{
 return retiredUpstreamPatterns.filter(pattern=>pattern.test(source)).map(String);
}

it('keeps retired WordPress HTTP adapters out of the Next runtime source tree',()=>{
 for(const file of retired)expect(existsSync(resolve(server,file)),file).toBe(false);
});

it('keeps WordPress upstream configuration and core REST calls out of Next runtime sources',()=>{
 const violations=runtimeSources(runtime).flatMap(file=>{
  const matches=retiredUpstreamReferences(readFileSync(file,'utf8'));
  return matches.map(match=>`${file}: ${match}`);
 });
 expect(violations).toEqual([]);
});

it('detects retired upstream patterns while allowing preserved WEACT media URLs',()=>{
 expect(retiredUpstreamReferences('process.env.WORDPRESS_API_BASE_URL')).toContain(String(retiredUpstreamPatterns[0]));
 expect(retiredUpstreamReferences('fetch(origin + "/wp-json/wp/v2/posts")')).toContain(String(retiredUpstreamPatterns[2]));
 expect(retiredUpstreamReferences('"/wp-json/weact/v1/cms-media/0/12/id/v1/sha/detail_960.webp"')).toEqual([]);
});
