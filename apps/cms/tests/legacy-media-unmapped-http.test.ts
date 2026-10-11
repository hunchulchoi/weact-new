import { describe, expect, it } from 'vitest';
import { legacyMediaUnmappedResponse } from '@/server/legacy-media-unmapped-http';
import { GET as readLegacyMedia } from '@/app/api/cms/media/route';
import { GET as listLegacyMedia } from '@/app/api/cms/media-library/route';
import { POST as uploadLegacyMedia } from '@/app/api/cms/media-upload/route';

describe('unmapped legacy CMS media gate', () => {
  it('fails closed with private no-store response until a verified PostgreSQL object manifest exists', async () => {
    const response = legacyMediaUnmappedResponse();
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await response.json()).toEqual({ error: { code: 'SOURCE_UNAVAILABLE' } });
  });
  it('keeps legacy attachment routes off WordPress until their identity-to-object mapping is imported', async()=>{
    for(const response of [readLegacyMedia(),listLegacyMedia(),uploadLegacyMedia()]){
      expect(response.status).toBe(503);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(await response.json()).toEqual({error:{code:'SOURCE_UNAVAILABLE'}});
    }
  });
});
