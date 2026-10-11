// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {clientManagementWritesEnabled} from '@/server/client-management-write-gate';

const h=vi.hoisted(()=>({loadConfig:vi.fn()}));
vi.mock('@/server/config',()=>({loadConfig:h.loadConfig}));

afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});

it('uses the native client-write flag without a WordPress API origin',()=>{
  vi.stubEnv('NODE_ENV','production');
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','https://weact-new.devfor.link');
  vi.stubEnv('WEACT_API_BASE_URL','');
  vi.stubEnv('WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED','1');
  expect(clientManagementWritesEnabled()).toBe(true);
});

it('fails closed for disabled or malformed native client-write flags',()=>{
  vi.stubEnv('NODE_ENV','production');
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','https://weact-new.devfor.link');
  vi.stubEnv('WEACT_API_BASE_URL','');
  vi.stubEnv('WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED','0');
  expect(clientManagementWritesEnabled()).toBe(false);
  vi.stubEnv('WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED','yes');
  expect(clientManagementWritesEnabled()).toBe(false);
});

it('does not consult legacy WordPress config when native writes are not enabled',()=>{
  const run='12345678-1234-4234-8234-123456789abc';
  vi.stubEnv('NODE_ENV','test');
  vi.stubEnv('WEACT_API_BASE_URL',`http://weact-cms-fixture-${run}-native:18082`);
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','https://weact-new.devfor.link');
  vi.stubEnv('WEACT_CMS_PRIVATE_FIXTURE','1');
  vi.stubEnv('WEACT_CMS_PRIVATE_FIXTURE_RUN',run);
  vi.stubEnv('WEACT_CMS_DRAFT_PILOT_ALLOW','1');
  vi.stubEnv('WEACT_CMS_DRAFT_PILOT_RUN',run);
  vi.stubEnv('WEACT_CMS_WRITE_ENABLED','1');
  vi.stubEnv('WEACT_CMS_WRITE_SCOPE','fixture');
  h.loadConfig.mockReturnValue({writesEnabled:true});
  expect(clientManagementWritesEnabled()).toBe(false);
  expect(h.loadConfig).not.toHaveBeenCalled();
});
