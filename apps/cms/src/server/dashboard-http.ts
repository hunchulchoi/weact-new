import 'server-only';
import {PostgresLegacyPublicReadRepository} from '../infrastructure/postgres-legacy-public-read-repository';
import type { CmsDashboard, DashboardContentCard, DashboardContentMode } from '@/contracts/dashboard';
import { CmsSourceError } from './cms-source-error';
import { CmsSessionError } from '../application/cms-session-resolver';
import { readOwnedCmsSessionToken } from './owned-cms-session-http';
import { ownedCmsSessionRuntime } from './owned-cms-session-runtime';
import { cmsPostgresRuntime } from './cms-postgres-runtime';
import { dashboardSearchSelection } from './dashboard-selection';

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff' };
const fail = (code: ConstructorParameters<typeof CmsSourceError>[0], status: number) => new CmsSourceError(code, status);
function modeQuery(search: string): DashboardContentMode { return dashboardSearchSelection(search); }

export function dashboardMethodNotAllowed(request?: Request): Response {
  return new Response(request?.method === 'HEAD' ? null : JSON.stringify({ error: { code: 'INVALID_REQUEST', message: 'GET 요청만 지원합니다.' } }),
    { status: 405, headers: { ...headers, Allow: 'GET', 'Content-Type': 'application/json' } });
}

async function readDashboard(request: Request): Promise<CmsDashboard> {
  const token = readOwnedCmsSessionToken(request);
  if (!token) throw fail('AUTH_REQUIRED', 401);
  const session = await ownedCmsSessionRuntime.resolve(token);
  const url = new URL(request.url);
  if (url.pathname !== '/api/cms/dashboard' || url.hash) throw fail('INVALID_REQUEST', 400);
  const mode = modeQuery(url.search);
  const reader = cmsPostgresRuntime().legacyCmsReads;
  const workspace = await reader.workspace(session.actorId);
  const resources = workspace.resources.filter(resource => resource.type === 'stories' && resource.operations.view).slice(0, 5);
  const content: DashboardContentCard[] = [];
  for (let offset = 0; offset < resources.length; offset += 2) {
    const batch = resources.slice(offset, offset + 2);
    const results = await Promise.allSettled(batch.map(resource => reader.items(session.actorId, {
      resource: resource.id, page: 1, perPage: 5, q: '',
      status: mode === 'published' ? 'publish' : 'all', sort: mode === 'published' ? 'published_desc' : 'modified_desc',
    })));
    for (let i = 0; i < results.length; i++) {
      const result = results[i]!;
      if (result.status === 'fulfilled') content.push({ resource: batch[i]!.id, label: batch[i]!.label,
        status: 'ready', total: result.value.total, items: result.value.items });
      else if (result.reason instanceof CmsSourceError && result.reason.status < 500) throw result.reason;
      else content.push({ resource: batch[i]!.id, label: batch[i]!.label, status: 'unavailable' });
    }
  }
  let animals:CmsDashboard['animals']=null;
  const db=cmsPostgresRuntime(),grant=await db.access.resolve(session.actorId,'animals');
  if(grant?.actorId===session.actorId&&grant.resource==='animals'&&grant.view){
   try{const repo=new PostgresLegacyPublicReadRepository(db.pool),pages=await Promise.all((['available','preparing','adopted','honorary'] as const).map(tab=>repo.animals({tab,page:1,q:'',species:null,sex:null,minAge:null,maxAge:null,minWeight:null,maxWeight:null})));
    animals={status:'ready',asOf:new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),counts:{total:pages.slice(0,3).reduce((sum,p)=>sum+p.total,0),inCare:pages[0]!.total+pages[1]!.total,recruiting:pages[0]!.total,adopted:pages[2]!.total,underReview:Number((await db.pool.query("SELECT count(*) AS count FROM weact_cms.cms_legacy_public_animals WHERE publication_status='published' AND is_hall_of_fame=false AND application_status='under_review'")).rows[0]!.count)}};
   }catch{animals={status:'unavailable'};}
   const currentGrant=await db.access.resolve(session.actorId,'animals');if(!currentGrant?.view||currentGrant.actorId!==session.actorId)animals=null;
  }
  // Check the PostgreSQL session again after buffered reads so revocation discards the response.
  const current = await ownedCmsSessionRuntime.resolve(token);
  if (current.actorId !== session.actorId || current.sessionId !== session.sessionId || current.identityVersion !== session.identityVersion) throw fail('AUTH_REQUIRED', 401);
  return { actorLabel: workspace.actor.label, asOf: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), timeZone: 'Asia/Seoul',
    animals, content, contentMode: mode, donations: { status: 'not_connected' } };
}

export async function dashboardRequest(request: Request): Promise<Response> {
  if (request.method !== 'GET') return dashboardMethodNotAllowed(request);
  try { return Response.json(await readDashboard(request), { headers }); }
  catch (error) {
    const safe = error instanceof CmsSourceError ? error
      : error instanceof CmsSessionError ? fail(error.code, error.status) : fail('SOURCE_UNAVAILABLE', 503);
    return Response.json({ error: { code: safe.code, message: safe.message } }, { status: safe.status, headers });
  }
}
