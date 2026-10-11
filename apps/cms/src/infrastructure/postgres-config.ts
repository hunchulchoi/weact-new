const DATABASE_ENV='WEACT_CMS_DATABASE_URL';
const DATABASE_NAME='weact';
const DEFAULT_MAX=8;
const DEFAULT_CONNECTION_TIMEOUT_MS=5_000;
const DEFAULT_IDLE_TIMEOUT_MS=30_000;

export type CmsPostgresConfig={
 connectionString:string;
 max:number;
 connectionTimeoutMillis:number;
 idleTimeoutMillis:number;
 applicationName:'weact-cms';
};

export class CmsPostgresConfigurationError extends Error{
 constructor(){super(`Invalid ${DATABASE_ENV} configuration`);this.name='CmsPostgresConfigurationError';}
}

function invalid():never{throw new CmsPostgresConfigurationError();}
function positiveInt(value:string|undefined,fallback:number):number{
 if(value===undefined)return fallback;
 if(!/^[1-9][0-9]*$/.test(value))return invalid();
 const parsed=Number(value);if(!Number.isSafeInteger(parsed)||parsed>60_000)return invalid();return parsed;
}
function isLoopback(hostname:string):boolean{
 const host=hostname.toLowerCase().replace(/^\[|\]$/g,'');
 return host==='localhost'||host.endsWith('.localhost')||host==='::1'||host==='0:0:0:0:0:0:0:1'||/^127(?:\.\d{1,3}){3}$/.test(host);
}

/** Parses only a dedicated, remote PostgreSQL database URL; never reveals URL contents. */
export function parseCmsPostgresConfig(env:NodeJS.ProcessEnv|Record<string,string|undefined>):CmsPostgresConfig{
 const raw=env[DATABASE_ENV];if(typeof raw!=='string'||raw.length===0||raw.length>4096)return invalid();
 let url:URL;
 try{url=new URL(raw);}catch{return invalid();}
 if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname||!url.username||!url.password||isLoopback(url.hostname))return invalid();
 let database='';try{database=decodeURIComponent(url.pathname.slice(1));}catch{return invalid();}
 if(database!==DATABASE_NAME||url.pathname.slice(1).includes('/')||url.hash)return invalid();
 const sslModes=url.searchParams.getAll('sslmode');
 // The CMS connects to approved remote Stage storage only. Encryption without
 // CA and hostname checks is insufficient for credentials and account data.
 const verifiedTls=sslModes.length===1&&sslModes[0]==='verify-full';
 const explicitlyAllowedInternalPlaintext=sslModes.length===1&&sslModes[0]==='disable'
  &&url.hostname.toLowerCase()==='postgres'
  &&env.WEACT_CMS_PG_INTERNAL_PLAINTEXT==='1';
 if(!verifiedTls&&!explicitlyAllowedInternalPlaintext)return invalid();
 if([...url.searchParams.keys()].some(key=>key.toLowerCase()==='host'))return invalid();
 return {
  connectionString:raw,
  max:positiveInt(env.WEACT_CMS_PG_POOL_MAX,DEFAULT_MAX),
  connectionTimeoutMillis:positiveInt(env.WEACT_CMS_PG_CONNECT_TIMEOUT_MS,DEFAULT_CONNECTION_TIMEOUT_MS),
  idleTimeoutMillis:positiveInt(env.WEACT_CMS_PG_IDLE_TIMEOUT_MS,DEFAULT_IDLE_TIMEOUT_MS),
  applicationName:'weact-cms',
 };
}
