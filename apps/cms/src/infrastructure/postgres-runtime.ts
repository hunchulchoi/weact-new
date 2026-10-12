import 'server-only';
import {Pool,type PoolClient,type PoolConfig,type QueryResultRow} from 'pg';
import {parseCmsPostgresConfig} from './postgres-config';
export {parseCmsPostgresConfig,CmsPostgresConfigurationError} from './postgres-config';
export type {CmsPostgresConfig} from './postgres-config';
import {PostgresDraftRepository,type DraftSqlClient,type DraftSqlPool,type DraftSqlResult} from './postgres-draft-repository';
import {PostgresOwnedIdentityRepository,PostgresOwnedSessionRepository,type SessionSqlClient} from './postgres-session-repository';
import {PostgresSessionLifecycleRepository,type SessionLifecycleSqlClient,type SessionLifecycleSqlPool,type SessionLifecycleSqlResult} from './postgres-session-lifecycle-repository';
import {PostgresOwnedCredentialAccountRepository} from './postgres-credential-repository';
import {PostgresOwnedCmsAccessRepository} from './postgres-owned-cms-access-repository';
import {PostgresOwnedPublicationRepository,type OwnedPublicationSqlClient,type OwnedPublicationSqlPool,type OwnedPublicationSqlResult} from './postgres-owned-publication-repository';
import {PostgresOwnedDraftListReader} from './postgres-owned-draft-list-reader';
import {PostgresLegacyCmsReadRepository} from './postgres-legacy-cms-read-repository';
import {PostgresLegacyCmsWriteRepository} from './postgres-legacy-cms-write-repository';
import {PostgresLegacyCmsPublicationRepository} from './postgres-legacy-cms-publication-repository';
import {PostgresOwnedPopupRepository,type OwnedPopupSqlClient,type OwnedPopupSqlPool} from './postgres-owned-popup-repository';
import {PostgresOwnedScheduleRepository,type OwnedScheduleSqlClient,type OwnedScheduleSqlPool} from './postgres-owned-schedule-repository';
import {PostgresPublicScheduleReader} from './postgres-public-schedule-reader';
import {PostgresOwnedAnimalRepository,type OwnedAnimalSqlClient,type OwnedAnimalSqlPool} from './postgres-owned-animal-repository';
import {PostgresBoardLayoutRepository,type BoardLayoutSqlClient,type BoardLayoutSqlPool} from './postgres-board-layout-repository';
import {PostgresClientManagementRepository} from './postgres-client-management-repository';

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
 legacyCmsWrites:PostgresLegacyCmsWriteRepository;
 legacyCmsPublications:PostgresLegacyCmsPublicationRepository;
 popups:PostgresOwnedPopupRepository;
 schedules:PostgresOwnedScheduleRepository;
 publicSchedules:PostgresPublicScheduleReader;
 animals:PostgresOwnedAnimalRepository;
 boardLayouts:PostgresBoardLayoutRepository;
 clientManagement:PostgresClientManagementRepository;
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
  legacyCmsWrites:new PostgresLegacyCmsWriteRepository(pool,new PostgresOwnedCmsAccessRepository(queryClient)),
  legacyCmsPublications:new PostgresLegacyCmsPublicationRepository(pool),
  popups:new PostgresOwnedPopupRepository(popupPool(pool)),
  schedules:new PostgresOwnedScheduleRepository(schedulePool(pool)),
  publicSchedules:new PostgresPublicScheduleReader(schedulePool(pool)),
  animals:new PostgresOwnedAnimalRepository(animalPool(pool)),
  boardLayouts:new PostgresBoardLayoutRepository(boardLayoutPool(pool)),
  clientManagement:new PostgresClientManagementRepository(pool as unknown as import('./postgres-client-management-repository').ClientManagementSqlClient),
  close:()=>pool.end(),
 };
}
