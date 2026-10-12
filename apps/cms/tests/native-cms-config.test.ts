// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {loadNativeCmsConfig} from '@/server/native-cms-config';

afterEach(()=>vi.unstubAllEnvs());

it('loads the native public origin without requiring a legacy WordPress API URL',()=>{
  vi.stubEnv('NODE_ENV','production');
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','https://weact-new.devfor.link');
  vi.stubEnv('WEACT_API_BASE_URL','');
  expect(loadNativeCmsConfig()).toEqual({publicOrigin:'https://weact-new.devfor.link'});
});

it('allows the isolated Stage public origin',()=>{
  vi.stubEnv('NODE_ENV','production');
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','https://weact-next.devfor.link');
  expect(loadNativeCmsConfig()).toEqual({publicOrigin:'https://weact-next.devfor.link'});
});

it('allows only the configured local origin in development and test',()=>{
  vi.stubEnv('NODE_ENV','test');
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','http://127.0.0.1:18082');
  expect(loadNativeCmsConfig()).toEqual({publicOrigin:'http://127.0.0.1:18082'});
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','http://foreign.example');
  expect(()=>loadNativeCmsConfig()).toThrow();
});

it('allows the local Compose origin only with its explicit loopback flag',()=>{
  vi.stubEnv('NODE_ENV','production');
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','http://localhost:18080');
  vi.stubEnv('WEACT_CMS_LOCAL_HTTP_ORIGIN','1');
  expect(loadNativeCmsConfig()).toEqual({publicOrigin:'http://localhost:18080'});
  vi.stubEnv('WEACT_CMS_LOCAL_HTTP_ORIGIN','0');
  expect(()=>loadNativeCmsConfig()).toThrow();
  vi.stubEnv('WEACT_CMS_LOCAL_HTTP_ORIGIN',undefined);
  expect(()=>loadNativeCmsConfig()).toThrow();
});
