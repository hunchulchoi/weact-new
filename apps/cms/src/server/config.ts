import 'server-only';

export class ConfigError extends Error {
  constructor() { super('CMS 서버 설정을 확인해 주세요.'); this.name = 'ConfigError'; }
}
export type CmsConfig = { sourceOrigin: string; writesEnabled: boolean; prototypeEnabled: boolean; publicOrigin: string; searchBackend?: 'wordpress' | 'native'; draftPilotRun?: string; contentWriteScope?: 'cms' };
type Environment = Record<string, string | undefined>;
function flag(value: string | undefined): boolean {
  if (value === undefined || value === '0') return false;
  if (value === '1') return true;
  throw new ConfigError();
}
export function loadConfig(env: Environment = process.env): CmsConfig {
  const searchBackend = env.WEACT_CMS_SEARCH_BACKEND;
  if (searchBackend !== undefined && searchBackend !== 'wordpress' && searchBackend !== 'native') throw new ConfigError();
  const raw = env.WEACT_API_BASE_URL;
  const privateConfigured = env.WEACT_CMS_PRIVATE_FIXTURE !== undefined || env.WEACT_CMS_PRIVATE_FIXTURE_RUN !== undefined;
  const privateRun = env.WEACT_CMS_PRIVATE_FIXTURE_RUN;
  // Caller proves owned Docker network/container separately; configuration is never a grant.
  if (privateConfigured && (env.WEACT_CMS_PRIVATE_FIXTURE !== '1' || typeof privateRun !== 'string' || privateRun.length !== 36
    || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(privateRun)
    || raw !== `http://weact-cms-fixture-${privateRun}-native:18082`
    || env.WEACT_CMS_DRAFT_PILOT_ALLOW !== '1' || env.WEACT_CMS_DRAFT_PILOT_RUN !== privateRun
    || env.WEACT_CMS_WRITE_ENABLED !== '0' || env.WEACT_CMS_WRITE_SCOPE !== 'disabled'
    || env.WEACT_CMS_PUBLIC_ORIGIN !== 'https://weact-new.devfor.link')) throw new ConfigError();
  if (!raw || raw.length > 300 || /[\\\u0000-\u0020\u007f]/.test(raw)) throw new ConfigError();
  let url: URL;
  try { url = new URL(raw); } catch { throw new ConfigError(); }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') throw new ConfigError();
  const publicSource = url.origin === 'https://weact-new.devfor.link';
  const loopback = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)
    && ['development', 'test'].includes(env.NODE_ENV ?? '') && url.port === '18080';
  const stage = env.WEACT_CMS_ALLOW_STAGE_HTTP === '1' && url.origin === 'http://weact-new-nginx-1';
  if (!publicSource && !loopback && !stage && !privateConfigured) throw new ConfigError();
  const writesEnabled = flag(env.WEACT_CMS_WRITE_ENABLED);
  const publicOrigin = env.WEACT_CMS_PUBLIC_ORIGIN ?? (loopback ? `http://${url.hostname}:18081` : 'https://weact-new.devfor.link');
  if (publicOrigin !== 'https://weact-new.devfor.link' && !((loopback || stage) && /^http:\/\/(?:localhost|127\.0\.0\.1):1808[12]$/.test(publicOrigin))) throw new ConfigError();
  if (writesEnabled && (env.WEACT_CMS_WRITE_SCOPE !== 'fixture' || !(loopback || stage) || publicOrigin === 'https://weact-new.devfor.link')) throw new ConfigError();
  const draftPilot = flag(env.WEACT_CMS_DRAFT_PILOT_ALLOW), draftPilotRun = env.WEACT_CMS_DRAFT_PILOT_RUN;
  if (draftPilot || draftPilotRun !== undefined) {
    if (!draftPilot || typeof draftPilotRun !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(draftPilotRun)
      || !(stage || privateConfigured) || publicOrigin !== 'https://weact-new.devfor.link' || writesEnabled || env.WEACT_CMS_WRITE_SCOPE !== 'disabled') throw new ConfigError();
  }
  // Dedicated ordinary-content transport intent is not native write authority.
  // Keep the generic flag closed: its consumers also include accounts, animals,
  // publication, media and settings. None may inherit this future save-only scope.
  const contentWrite = flag(env.WEACT_CMS_CONTENT_WRITE_ENABLED);
  if (contentWrite || env.WEACT_CMS_CONTENT_WRITE_SCOPE !== undefined) {
    if (!contentWrite || env.WEACT_CMS_CONTENT_WRITE_SCOPE !== 'cms'
      || !(publicSource || stage) || publicOrigin !== 'https://weact-new.devfor.link'
      || env.WEACT_CMS_WRITE_ENABLED !== '0' || env.WEACT_CMS_WRITE_SCOPE !== 'disabled'
      || writesEnabled || draftPilot || privateConfigured) throw new ConfigError();
  }
  return { sourceOrigin: url.origin, publicOrigin, writesEnabled, prototypeEnabled: flag(env.WEACT_CMS_PROTOTYPE_ENABLED), ...(searchBackend === undefined ? {} : {searchBackend}), ...(draftPilot ? {draftPilotRun} : {}), ...(contentWrite ? {contentWriteScope:'cms' as const} : {}) };
}
