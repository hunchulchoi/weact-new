// @vitest-environment node
import {expect,it} from 'vitest';
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';

const root=resolve(process.cwd(),'src');

it('keeps editor image upload, library and read on owner-scoped Next routes',()=>{
 const editor=readFileSync(resolve(root,'components/OwnedDraftEditor.tsx'),'utf8');
 const photo=readFileSync(resolve(root,'lib/owned-cms-photo.ts'),'utf8');
 expect(editor).toContain('/api/cms/owned-drafts/${current.id}/media');
 expect(editor).toContain('/api/cms/owned-drafts/${draftId}/media');
 expect(photo).toContain('/api/cms/owned-media/');
 for(const path of [
  'server/media-source.ts','server/media-library-source.ts','server/media-upload-source.ts',
  'server/content-preview-media-source.ts','server/content-preview-media-http.ts','server/link-thumbnail-http.ts',
 ]) expect(existsSync(resolve(root,path)),path).toBe(false);
});
