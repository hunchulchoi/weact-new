// @vitest-environment node
import {afterEach,expect,it,vi} from 'vitest';
import {loadNativeCmsConfig} from '@/server/native-cms-config';
import {parseCmsPostgresConfig} from '@/infrastructure/postgres-config';
import {parseS3ObjectStoreConfig} from '@/infrastructure/s3-object-store';

afterEach(()=>vi.unstubAllEnvs());

it('loads the native public origin without requiring a legacy WordPress API URL',()=>{
  vi.stubEnv('NODE_ENV','production');
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','https://weact-new.devfor.link');
  vi.stubEnv('WEACT_API_BASE_URL','');
  expect(loadNativeCmsConfig()).toEqual({publicOrigin:'https://weact-new.devfor.link'});
});

it('accepts the dedicated Stage candidate hostname as a native public origin',()=>{
  vi.stubEnv('NODE_ENV','production');
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','https://weact-next.devfor.link');
  expect(loadNativeCmsConfig()).toEqual({publicOrigin:'https://weact-next.devfor.link'});
});

it('validates the public origin independently from database, storage, and legacy origin settings',()=>{
  vi.stubEnv('NODE_ENV','production');
  vi.stubEnv('WEACT_CMS_PUBLIC_ORIGIN','https://weact-new.devfor.link');
  vi.stubEnv('WEACT_API_BASE_URL','not a URL');
  vi.stubEnv('WEACT_CMS_DATABASE_URL','not a PostgreSQL URL');
  vi.stubEnv('WEACT_S3_ENDPOINT','not an S3 URL');
  expect(loadNativeCmsConfig()).toEqual({publicOrigin:'https://weact-new.devfor.link'});
});

it('validates database and storage connections without public or WordPress origins',()=>{
  const database=parseCmsPostgresConfig({
    WEACT_CMS_DATABASE_URL:'postgresql://cms_user:synthetic@stage.devfor.link:5432/weact?sslmode=verify-full',
  });
  const storage=parseS3ObjectStoreConfig({
    WEACT_S3_ENDPOINT:'http://minio:9000',
    WEACT_S3_FORCE_PATH_STYLE:'true',
    WEACT_S3_ACCESS_KEY:'synthetic-access',
    WEACT_S3_SECRET_KEY:'synthetic-secret',
    WEACT_S3_BUCKET_STAGING:'weact-staging',
    WEACT_S3_BUCKET_ORIGINALS:'weact-originals',
    WEACT_S3_BUCKET_DERIVATIVES:'weact-derivatives',
    WEACT_S3_KEY_PREFIX:'weact-new/',
    WEACT_ALLOW_STAGE_HTTP:'1',
    WEACT_ALLOW_STAGE_INTERNAL_S3:'1',
    WEACT_DATA_SCOPE:'weact-new',
  });
  expect(database.connectionString).toContain('stage.devfor.link');
  expect(storage.endpoint).toBe('http://minio:9000');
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
