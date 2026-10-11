// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { ownedCmsPublicOrigin } from '../src/server/owned-cms-origin';

afterEach(() => vi.unstubAllEnvs());

it('allows insecure HTTP only for the explicitly enabled localhost development origin', () => {
  vi.stubEnv('WEACT_CMS_LOCAL_HTTP_ORIGIN', '1');
  expect(ownedCmsPublicOrigin('http://localhost:18080')).toBe('http://localhost:18080');
  expect(ownedCmsPublicOrigin('http://localhost:18081')).toBe('http://localhost:18081');
});

it('rejects insecure or non-loopback origins when the development switch is absent', () => {
  vi.stubEnv('WEACT_CMS_LOCAL_HTTP_ORIGIN', '0');
  expect(() => ownedCmsPublicOrigin('http://localhost:18080')).toThrow('Invalid CMS public origin');
  expect(() => ownedCmsPublicOrigin('http://attacker.example:18080')).toThrow('Invalid CMS public origin');
});

it('rejects HTTP hosts and ports outside the exact loopback development endpoint', () => {
  vi.stubEnv('WEACT_CMS_LOCAL_HTTP_ORIGIN', '1');
  expect(() => ownedCmsPublicOrigin('http://127.0.0.1:18080')).toThrow('Invalid CMS public origin');
  expect(() => ownedCmsPublicOrigin('http://attacker.example:18080')).toThrow('Invalid CMS public origin');
});
