// @vitest-environment node
import {existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect,it} from 'vitest';

const server=resolve(dirname(fileURLToPath(import.meta.url)),'../src/server');
const retired=[
 'wordpress-source.ts','config.ts','source-session.ts','cms-request-body.ts',
 'animal-source.ts','animal-name-source.ts','animal-state-source.ts',
 'animal-history-http.ts','animal-name-http.ts','animal-state-http.ts',
 'client-management-route.ts','client-management-http.ts','client-accounts-source.ts','client-permissions-source.ts',
 'content-preview-http.ts','content-preview-source.ts','link-metadata-http.ts','link-metadata-service.ts','logout-http.ts',
];

it('keeps retired WordPress HTTP adapters out of the Next runtime source tree',()=>{
 for(const file of retired)expect(existsSync(resolve(server,file)),file).toBe(false);
});
