import 'server-only';

/** Browser-facing site origin for canonical/og URLs. Prefers the live Next stage host. */
export function publicSiteOrigin(env:Record<string,string|undefined>=process.env):string{
 const raw=env.WEACT_CMS_PUBLIC_ORIGIN;
 if(raw==='https://weact-next.devfor.link'||raw==='https://weact-new.devfor.link')return raw;
 return 'https://weact-next.devfor.link';
}
