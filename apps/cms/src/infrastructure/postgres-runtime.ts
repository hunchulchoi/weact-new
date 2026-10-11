import 'server-only';
import {Pool,type PoolClient,type PoolConfig,type QueryResultRow} from 'pg';
import {PostgresDraftRepository,type DraftSqlClient,type DraftSqlPool,type DraftSqlResult} from './postgres-draft-repository';
import {PostgresOwnedIdentityRepository,PostgresOwnedSessionRepository,type SessionSqlClient} from './postgres-session-repository';
import {PostgresSessionLifecycleRepository,type SessionLifecycleSqlClient,type SessionLifecycleSqlPool,type SessionLifecycleSqlResult} from './postgres-session-lifecycle-repository';
import {PostgresOwnedCredentialAccountRepository} from './postgres-credential-repository';
import {PostgresOwnedCmsAccessRepository} from './postgres-owned-cms-access-repository';
import {PostgresOwnedPublicationRepository,type OwnedPublicationSqlClient,type OwnedPublicationSqlPool,type OwnedPublicationSqlResult} from './postgres-owned-publication-repository';
import {PostgresOwnedDraftListReader} from './postgres-owned-draft-list-reader';
import {PostgresLegacyCmsReadRepository} from './postgres-legacy-cms-read-repository';
import {PostgresOwnedPopupRepository,type OwnedPopupSqlClient,type OwnedPopupSqlPool} from './postgres-owned-popup-repository';
import {PostgresOwnedScheduleRepository,type OwnedScheduleSqlClient,type OwnedScheduleSqlPool} from './postgres-owned-schedule-repository';
import {PostgresOwnedAnimalRepository,type OwnedAnimalSqlClient,type OwnedAnimalSqlPool} from './postgres-owned-animal-repository';
import {PostgresBoardLayoutRepository,type BoardLayoutSqlClient,type BoardLayoutSqlPool} from './postgres-board-layout-repository';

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
 if(sslModes.length!==1||sslModes[0]!=='verify-full')return invalid();
 if([...url.searchParams.keys()].some(key=>key.toLowerCase()==='host'))return invalid();
 return {
  connectionString:raw,
  max:positiveInt(env.WEACT_CMS_PG_POOL_MAX,DEFAULT_MAX),
  connectionTimeoutMillis:positiveInt(env.WEACT_CMS_PG_CONNECT_TIMEOUT_MS,DEFAULT_CONNECTION_TIMEOUT_MS),
  idleTimeoutMillis:positiveInt(env.WEACT_CMS_PG_IDLE_TIMEOUT_MS,DEFAULT_IDLE_TIMEOUT_MS),
  applicationName:'weact-cms',
 };
}

type CmsPool=Pick<Pool,'connect'|'query'|'end'>;
function draftPool(pool:CmsPool):DraftSqlPool{
 return {async connect():Promise<DraftSqlClient>{
  const client=await pool.connect();
  return {
   async query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values:readonly unknown[]=[]):Promise<DraftSqlResult<Row>>{
    const result=await client.query<Row & QueryResultRow>(sql,[...values]);
    return {rows:result.rows as Row[],rowCount:result.rowCount};
   },
   release(){client.release();},
  };
 }};
}
function lifecyclePool(pool:CmsPool):SessionLifecycleSqlPool{
 return {async connect():Promise<SessionLifecycleSqlClient>{
  const client=await pool.connect();
  return {
   async query(sql:string,values:readonly unknown[]=[]):Promise<SessionLifecycleSqlResult>{
    const result=await client.query<Record<string,unknown>&QueryResultRow>(sql,[...values]);
    return {rows:result.rows,rowCount:result.rowCount};
   },
   release(){client.release();},
  };
 }};
}
function publicationPool(pool:CmsPool):OwnedPublicationSqlPool{
 return {async connect():Promise<OwnedPublicationSqlClient>{
  const client=await pool.connect();
  return {
   async query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values:readonly unknown[]=[]):Promise<OwnedPublicationSqlResult<Row>>{
    const result=await client.query<Row & QueryResultRow>(sql,[...values]);
    return {rows:result.rows as Row[],rowCount:result.rowCount};
   },
   release(){client.release();},
  };
 }};
}
function sessionClient(pool:CmsPool):SessionSqlClient{
 return {async query(sql:string,values:readonly unknown[]){
  const result=await pool.query<Record<string,unknown>&QueryResultRow>(sql,[...values]);
  return {rows:result.rows,rowCount:result.rowCount};
 }};
}
function popupPool(pool:CmsPool):OwnedPopupSqlPool{return {async connect():Promise<OwnedPopupSqlClient>{
 const client=await pool.connect();return {async query(sql:string,values:readonly unknown[]=[]){const result=await client.query<Record<string,unknown>&QueryResultRow>(sql,[...values]);return {rows:result.rows,rowCount:result.rowCount};},release(){client.release();}};
}};}
function schedulePool(pool:CmsPool):OwnedScheduleSqlPool{return {async connect():Promise<OwnedScheduleSqlClient>{
 const client=await pool.connect();return {async query(sql:string,values:readonly unknown[]=[]){const result=await client.query<Record<string,unknown>&QueryResultRow>(sql,[...values]);return {rows:result.rows,rowCount:result.rowCount};},release(){client.release();}};
}};}

function animalPool(pool:CmsPool):OwnedAnimalSqlPool{return {async connect():Promise<OwnedAnimalSqlClient>{
 const client=await pool.connect();return {async query(sql:string,values:readonly unknown[]=[]){const result=await client.query<Record<string,unknown>&QueryResultRow>(sql,[...values]);return {rows:result.rows,rowCount:result.rowCount};},release(){client.release();}};
}};}

function boardLayoutPool(pool:CmsPool):BoardLayoutSqlPool{return {async query(sql:string,values:readonly unknown[]=[]){const result=await pool.query<Record<string,unknown>&QueryResultRow>(sql,[...values]);return {rows:result.rows,rowCount:result.rowCount};},async connect():Promise<BoardLayoutSqlClient>{const client=await pool.connect();return {async query(sql:string,values:readonly unknown[]=[]){const result=await client.query<Record<string,unknown>&QueryResultRow>(sql,[...values]);return {rows:result.rows,rowCount:result.rowCount};},release(){client.release();}};}};}

export type CmsPostgresRuntime={
 /** The concrete node-postgres pool used by every repository in this runtime. */
 pool:Pool;
 drafts:PostgresDraftRepository;
 sessions:PostgresOwnedSessionRepository;
 identities:PostgresOwnedIdentityRepository;
 credentials:PostgresOwnedCredentialAccountRepository;
 access:PostgresOwnedCmsAccessRepository;
 sessionLifecycle:PostgresSessionLifecycleRepository;
 publications:PostgresOwnedPublicationRepository;
 ownedDraftList:PostgresOwnedDraftListReader;
 legacyCmsReads:PostgresLegacyCmsReadRepository;
 popups:PostgresOwnedPopupRepository;
 schedules:PostgresOwnedScheduleRepository;
 animals:PostgresOwnedAnimalRepository;
 boardLayouts:PostgresBoardLayoutRepository;
 close():Promise<void>;
};

/** Creates the server-only production pg runtime and all owned-CMS adapters. */
export function createCmsPostgresRuntime(options:{env?:NodeJS.ProcessEnv|Record<string,string|undefined>}={}):CmsPostgresRuntime{
 const config=parseCmsPostgresConfig(options.env??process.env);
 const pool=new Pool({
  connectionString:config.connectionString,
  max:config.max,
  connectionTimeoutMillis:config.connectionTimeoutMillis,
  idleTimeoutMillis:config.idleTimeoutMillis,
  application_name:config.applicationName,
 } satisfies PoolConfig);
 const queryClient=sessionClient(pool);
 return {
  pool,
  drafts:new PostgresDraftRepository(draftPool(pool)),
  sessions:new PostgresOwnedSessionRepository(queryClient),
  identities:new PostgresOwnedIdentityRepository(queryClient),
  credentials:new PostgresOwnedCredentialAccountRepository(queryClient),
  access:new PostgresOwnedCmsAccessRepository(queryClient),
  sessionLifecycle:new PostgresSessionLifecycleRepository(lifecyclePool(pool)),
  publications:new PostgresOwnedPublicationRepository(publicationPool(pool)),
  ownedDraftList:new PostgresOwnedDraftListReader(queryClient),
  legacyCmsReads:new PostgresLegacyCmsReadRepository(pool,new PostgresOwnedCmsAccessRepository(queryClient)),
  popups:new PostgresOwnedPopupRepository(popupPool(pool)),
  schedules:new PostgresOwnedScheduleRepository(schedulePool(pool)),
  animals:new PostgresOwnedAnimalRepository(animalPool(pool)),
  boardLayouts:new PostgresBoardLayoutRepository(boardLayoutPool(pool)),
  close:()=>pool.end(),
 };
}
