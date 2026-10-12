import {afterEach,describe,expect,it,vi} from 'vitest';
import {ownedCmsPublicOrigin,ownedCmsRequestUrl} from '../src/server/owned-cms-origin';

const origin='https://weact-next.devfor.link';

afterEach(()=>vi.unstubAllEnvs());

it('allows insecure HTTP only for the explicitly enabled localhost development origin',()=>{
 vi.stubEnv('WEACT_CMS_LOCAL_HTTP_ORIGIN','1');
 expect(ownedCmsPublicOrigin('http://localhost:18080')).toBe('http://localhost:18080');
 expect(ownedCmsPublicOrigin('http://localhost:18081')).toBe('http://localhost:18081');
});

it('rejects insecure or non-loopback origins when the development switch is absent',()=>{
 vi.stubEnv('WEACT_CMS_LOCAL_HTTP_ORIGIN','0');
 expect(()=>ownedCmsPublicOrigin('http://localhost:18080')).toThrow('Invalid CMS public origin');
 expect(()=>ownedCmsPublicOrigin('http://attacker.example:18080')).toThrow('Invalid CMS public origin');
});

it('rejects HTTP hosts and ports outside the exact loopback development endpoint',()=>{
 vi.stubEnv('WEACT_CMS_LOCAL_HTTP_ORIGIN','1');
 expect(()=>ownedCmsPublicOrigin('http://127.0.0.1:18080')).toThrow('Invalid CMS public origin');
 expect(()=>ownedCmsPublicOrigin('http://attacker.example:18080')).toThrow('Invalid CMS public origin');
});

describe('owned CMS public request URL behind reverse proxy',()=>{
 it('keeps a directly addressed public URL',()=>{
  const request=new Request(origin+'/api/cms/session');
  expect(ownedCmsRequestUrl(request,origin)?.href).toBe(origin+'/api/cms/session');
 });
 it('reconstructs a container URL only when forwarded host and protocol match the configured public origin',()=>{
  const request=new Request('http://next-cms:3000/api/cms/owned-drafts?limit=10',{headers:{
   Host:'next-cms:3000','X-Forwarded-Host':'weact-next.devfor.link','X-Forwarded-Proto':'https',
  }});
  expect(ownedCmsRequestUrl(request,origin)?.href).toBe(origin+'/api/cms/owned-drafts?limit=10');
 });
 it.each([
  ['wrong host',{'X-Forwarded-Host':'attacker.example','X-Forwarded-Proto':'https'}],
  ['wrong protocol',{'X-Forwarded-Host':'weact-next.devfor.link','X-Forwarded-Proto':'http'}],
  ['ambiguous host',{'X-Forwarded-Host':'weact-next.devfor.link,attacker.example','X-Forwarded-Proto':'https'}],
  ['ambiguous protocol',{'X-Forwarded-Host':'weact-next.devfor.link','X-Forwarded-Proto':'https,http'}],
  ['missing forwarded host',{'X-Forwarded-Proto':'https'}],
  ['missing forwarded protocol',{'X-Forwarded-Host':'weact-next.devfor.link'}],
 ])('rejects %s for an internal request URL',(_label,headers)=>{
  const request=new Request('http://next-cms:3000/api/cms/session',{headers});
  expect(ownedCmsRequestUrl(request,origin)).toBeNull();
 });
 it('rejects an unrelated direct URL without trusted proxy headers',()=>{
  expect(ownedCmsRequestUrl(new Request('https://attacker.example/api/cms/session'),origin)).toBeNull();
 });
});
