// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { loadConfig, ConfigError } from '../src/server/config';

describe('server-only source configuration', () => {
  it('keeps WordPress authoritative and real writes closed by default', () => {
    const config = loadConfig({ WEACT_API_BASE_URL: 'https://weact-new.devfor.link' });
    expect(config.sourceOrigin).toBe('https://weact-new.devfor.link');
    expect(config.writesEnabled).toBe(false);
    expect(config.prototypeEnabled).toBe(false);
  });
  it('rejects invalid endpoints and credentials without echoing inputs', () => {
    for (const url of ['https://private-user:private-pass@weact-new.devfor.link',
      'file:///etc/passwd', 'https://other.example', 'https://weact-new.devfor.link/path',
      'https://weact-new.devfor.link/?cookie=private', 'https://weact-new.devfor.link/#secret',
      'http://localhost:18080', 'http://169.254.169.254', '//weact-new.devfor.link']) {
      expect(() => loadConfig({ WEACT_API_BASE_URL: url, NODE_ENV: 'production' })).toThrow(ConfigError);
      try { loadConfig({ WEACT_API_BASE_URL: url, NODE_ENV: 'production' }); }
      catch (error) { expect(String(error)).not.toMatch(/private|passwd|cookie|secret/); }
    }
  });
  it('permits explicit loopback development and approved stage internal HTTP only', () => {
    expect(loadConfig({ NODE_ENV: 'development', WEACT_API_BASE_URL: 'http://localhost:18080' }).sourceOrigin).toBe('http://localhost:18080');
    expect(loadConfig({ WEACT_API_BASE_URL: 'http://weact-new-nginx-1', WEACT_CMS_ALLOW_STAGE_HTTP: '1' }).sourceOrigin).toBe('http://weact-new-nginx-1');
    expect(() => loadConfig({ WEACT_API_BASE_URL: 'http://weact-new-nginx-1' })).toThrow();
  });
  it('does not silently open writes or treat malformed feature flags as permission', () => {
    for (const flag of ['true', 'yes', '', '2'])
      expect(() => loadConfig({ WEACT_API_BASE_URL: 'https://weact-new.devfor.link', WEACT_CMS_WRITE_ENABLED: flag })).toThrow();
    expect(() => loadConfig({ WEACT_API_BASE_URL: 'https://weact-new.devfor.link', WEACT_CMS_WRITE_ENABLED: '1' })).toThrow();
  });
});
