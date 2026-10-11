import 'server-only';
import {cmsSourceJson} from './cms-source-json';
import {featuredPhotoValue} from './featured-media-value';
import { loadConfig } from './config';
import {draftPilotValue,type DraftPilotProof} from './draft-pilot-session';
import { selectSourceCookie } from './source-session';
import { actorValue, record, resourceId, workspaceValue, pageValue, summaryValue, lifecycleValue, trashValue, visibilityValue, STATUSES, SORTS } from './source-contract';
import { prepareForEditor } from './content-compatibility';
import { mutationInput } from './mutation-input';
import { createInput } from './create-input';
import {restoreInput,ownerId,revisionId} from './restore-input';
import {trashInput} from './trash-input';
import {visibilityInput,utcSeconds} from './visibility-input';
import {revisionPageValue,revisionDetailValue} from './revision-value';
import type {RevisionPage,RevisionDetail} from '@/contracts/cms-revisions';
import type { CmsFilters, EditorDocument } from '@/contracts/cms';

export class CmsSourceError extends Error {
  constructor(public code: 'SOURCE_UNAVAILABLE' | 'AUTH_REQUIRED' | 'WRITE_DISABLED' | 'FORBIDDEN' | 'NOT_FOUND' | 'INVALID_REQUEST' | 'CONFLICT' | 'UNSUPPORTED_CONTENT', public status: number) {
    super(code === 'CONFLICT' ? '다른 곳에서 수정된 글입니다. 입력은 그대로 유지됩니다.' : code === 'UNSUPPORTED_CONTENT' ? '원문 구조를 보존하기 위해 저장을 중단했습니다.' : code === 'AUTH_REQUIRED' ? '로그인이 필요합니다.' : code === 'FORBIDDEN' ? '접근 권한이 없습니다.' : code === 'NOT_FOUND' ? '자료를 찾을 수 없습니다.' : code === 'INVALID_REQUEST' ? '요청 형식을 확인해 주세요.' : code === 'WRITE_DISABLED' ? '저장 연결을 준비 중입니다.' : '자료를 불러올 수 없습니다. 다시 시도해 주세요.');
    this.name = 'CmsSourceError';
  }
}
/** Supplied by the server auth adapter, never parsed from client JSON/query fields. */
export type ValidatedSourceSession = Readonly<{ actorId: number; cookie: string; restNonce: string; expiresAt: number }>;
type Fetcher = (input: string, init: RequestInit) => Promise<Response>;
// JSON can escape a single HTML byte into six bytes; keep a bounded envelope allowance.
const MAX_RESPONSE_BYTES = 6 * 2 * 1024 * 1024 + 1024 * 1024;
export class WordPressSource {
  private readonly origin: string;
  private readonly writesEnabled: boolean;
  private readonly ordinaryContentConfigured: boolean;
  private readonly draftPilotRun?: string;
  private readonly pilotSessions = new WeakMap<ValidatedSourceSession,DraftPilotProof>();
  constructor(origin: string, private readonly fetcher: Fetcher = fetch) {
    const config = loadConfig({ ...process.env, WEACT_API_BASE_URL: origin });
    this.origin = config.sourceOrigin;this.writesEnabled=config.writesEnabled;this.draftPilotRun=config.draftPilotRun;this.ordinaryContentConfigured=config.contentWriteScope==='cms';
  }
  private async request(path: string, session?: ValidatedSourceSession, bootstrapCookie?: string, input?: unknown, bootstrapAction: 'weact_cms_session' | 'weact_cms_logout_session' = 'weact_cms_session'): Promise<unknown> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (bootstrapCookie) headers.Cookie = bootstrapCookie;
    if (session) { headers.Cookie = session.cookie; headers['X-WP-Nonce'] = session.restNonce; }
    if (input !== undefined) headers['Content-Type'] = 'application/json';
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let received: Response | undefined;
    const unavailable = () => new CmsSourceError('SOURCE_UNAVAILABLE', 503);
    // Fetch implementations and stream cancellation may ignore AbortSignal. Bound
    // the caller's entire header/body wait independently of those implementations.
    const cancel = (target: { cancel(): Promise<unknown> } | null | undefined) => {
      try { if (target) void target.cancel().catch(() => {}); } catch { /* Cleanup cannot hold or replace the bounded result. */ }
    };
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => { controller.abort(); reject(unavailable()); }, 5000);
    });
    const operation = (async () => {
      const response = await this.fetcher(this.origin + (bootstrapCookie ? '/wp-admin/admin-post.php?action=' + bootstrapAction : '/wp-json/' + path), {
        method: input === undefined ? 'GET' : 'POST', body: input === undefined ? undefined : JSON.stringify(input), headers, redirect: 'error', cache: 'no-store', signal: controller.signal,
      });
      // A response delivered after Promise.race settled must not become a session
      // or acquire a body reader. Cancel its stream without waiting for cleanup.
      if (controller.signal.aborted) { cancel(response.body); throw unavailable(); }
      received = response;
      if (session || bootstrapCookie) {
        const errors: Record<number, ConstructorParameters<typeof CmsSourceError>[0]> = { 400: 'INVALID_REQUEST', 401: 'AUTH_REQUIRED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 422: 'UNSUPPORTED_CONTENT' };
        if (errors[response.status]) throw new CmsSourceError(errors[response.status]!, response.status);
      }
      if (!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')) throw new Error();
      const size = response.headers.get('content-length');
      if (size && (!/^\d+$/.test(size) || Number(size) > MAX_RESPONSE_BYTES)) throw new Error();
      reader = response.body?.getReader(); if (!reader) throw new Error();
      const chunks: Uint8Array[] = []; let bytes = 0;
      while (true) {
        const result = await reader.read();
        if (controller.signal.aborted) throw unavailable();
        if (result.done) break;
        bytes += result.value.byteLength; if (bytes > MAX_RESPONSE_BYTES) throw new Error();
        chunks.push(result.value);
      }
      const body = new Uint8Array(bytes); let offset = 0;
      for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
      return cmsSourceJson(body);
    })();
    try {
      return await Promise.race([operation, deadline]);
    } catch (error) { if (error instanceof CmsSourceError) throw error; throw new CmsSourceError('SOURCE_UNAVAILABLE', 503); }
    finally {
      clearTimeout(timer); controller.abort();
      if (reader) { cancel(reader); try { reader.releaseLock(); } catch { /* Pending reads or cancellation cannot retain the caller. */ } }
      else cancel(received?.body);
    }
  }
  async probe(): Promise<{ available: true; source: 'wordpress'; writesEnabled: false }> {
    const data = await this.request('weact/v1/contents?limit=1');
    if (!data || typeof data !== 'object' || !Array.isArray((data as { items?: unknown }).items)) throw new CmsSourceError('SOURCE_UNAVAILABLE', 503);
    return { available: true, source: 'wordpress', writesEnabled: false };
  }
  async authenticate(header: string | null): Promise<ValidatedSourceSession> {
    return this.authenticateUsing(header,'weact_cms_session');
  }
  private async authenticateUsing(header: string | null, action: 'weact_cms_session' | 'weact_cms_logout_session'): Promise<ValidatedSourceSession> {
    const cookie = selectSourceCookie(header);
    if (!cookie) throw new CmsSourceError('AUTH_REQUIRED', 401);
    const response = await this.request('', undefined, cookie, undefined, action);
    try {
      const data = record(response);
      const actor = actorValue(data.actor);
      if (typeof data.restNonce !== 'string' || !/^[A-Za-z0-9]{10}$/.test(data.restNonce) || !Number.isSafeInteger(data.expiresAt)
        || (data.expiresAt as number) <= Date.now() || (data.expiresAt as number) > Date.now() + 365 * 86400000) throw new Error();
      const proof=draftPilotValue(data.draftPilot,actor.id,data.expiresAt as number,this.draftPilotRun);
      const session=Object.freeze({ actorId: actor.id, cookie, restNonce: data.restNonce, expiresAt: data.expiresAt as number });
      if(proof && action==='weact_cms_session' && this.draftPilotRun)this.pilotSessions.set(session,proof);
      return session;
    } catch { throw new CmsSourceError('SOURCE_UNAVAILABLE', 503); }
  }
  /** End only the signed native session, even after content rights were revoked. */
  async logout(header: string | null): Promise<{loggedOut:true}> {
    const session=await this.authenticateUsing(header,'weact_cms_logout_session');
    const response=await this.request('weact/v1/next-cms/logout',session,undefined,{});
    try {
      const value=record(response);
      if(Object.keys(value).length!==1 || value.loggedOut!==true)throw new Error();
      return {loggedOut:true};
    }catch {throw new CmsSourceError('SOURCE_UNAVAILABLE',503);}
  }
  private requireSession(session: ValidatedSourceSession | null): asserts session is ValidatedSourceSession {
    if (!session || !Number.isSafeInteger(session.actorId) || session.actorId < 1 || session.expiresAt <= Date.now()
      || selectSourceCookie(session.cookie) !== session.cookie || !/^[A-Za-z0-9]{10}$/.test(session.restNonce)) throw new CmsSourceError('AUTH_REQUIRED', 401);
  }
  /** Requires this adapter's freshly authenticated, unexpired native attestation. */
  allowsDraftPilot(session:ValidatedSourceSession|null|undefined,resource='stories.rescue'):boolean {
    if(!session || !this.draftPilotRun || resource!=='stories.rescue' || session.expiresAt<=Date.now())return false;
    const proof=this.pilotSessions.get(session);
    return !!proof && proof.actorId===session.actorId && proof.run===this.draftPilotRun && proof.expiresAt>Date.now();
  }
  async workspace(session: ValidatedSourceSession | null) {
    this.requireSession(session);
    const data = await this.request('weact/v1/next-cms/workspace', session);
    try {
      const pilot=this.allowsDraftPilot(session);
      const declared=record(data).contentWriteScope;
      if(declared!==undefined && declared!=='cms')throw new Error();
      const ordinary=this.ordinaryContentConfigured && declared==='cms';
      if(ordinary && record(data).writesEnabled!==false)throw new Error();
      const workspace = workspaceValue(data, this.writesEnabled || pilot || ordinary);
      if (workspace.actor.id !== session.actorId) throw new Error();
      if(pilot){
        if(workspace.resources.some(r=>r.id!=='stories.rescue'))throw new Error();
        workspace.resources=workspace.resources.map(r=>({...r,bulkPublication:false,operations:{...r.operations,delete:false}}));
      }
      if(ordinary){workspace.writesEnabled=false;workspace.resources=workspace.resources.map(r=>({...r,bulkPublication:false,operations:{...r.operations,create:false,delete:false}}));}
      return {...workspace,...(ordinary?{contentWriteScope:'cms' as const}:{})};
    } catch { throw new CmsSourceError('SOURCE_UNAVAILABLE', 503); }
  }
  /** Native workspace declares a transport mode, never an object permission. */
  private async ordinaryMode(session:ValidatedSourceSession):Promise<boolean> {
    return this.ordinaryContentConfigured && (await this.workspace(session)).contentWriteScope==='cms';
  }
  private requireResource(resource: string): void {
    if (typeof resource !== 'string' || resource.length > 100 || !/^[a-z][a-z._]*$/.test(resource)) throw new CmsSourceError('INVALID_REQUEST',400);
    try { resourceId(resource); } catch { throw new CmsSourceError('FORBIDDEN',403); }
  }
  async items(session: ValidatedSourceSession | null, query: CmsFilters & { resource: string; page: number; perPage: number }) {
    this.requireSession(session);
    this.requireResource(query.resource);
    try {
      if (!Number.isSafeInteger(query.page) || query.page < 1 || query.page > 100000 || !Number.isSafeInteger(query.perPage)
        || query.perPage < 1 || query.perPage > 50 || typeof query.q !== 'string' || Buffer.byteLength(query.q,'utf8') > 400
        || !['all',...STATUSES].includes(query.status) || !SORTS.includes(query.sort)) throw new Error();
    } catch { throw new CmsSourceError('INVALID_REQUEST', 400); }
    const ordinary=await this.ordinaryMode(session);
    const params = new URLSearchParams({ ...query, page: String(query.page), perPage: String(query.perPage) });
    const data = await this.request('weact/v1/next-cms/items?' + params, session);
    try {
      const pilot=this.allowsDraftPilot(session,query.resource);
      const page=pageValue(data, query.resource, query.page, query.perPage, this.writesEnabled || pilot || ordinary);
      if(pilot)page.items=page.items.map(item=>({...item,operations:{...item.operations,edit:item.status==='draft' && item.operations.edit,delete:false}}));
      if(ordinary)page.items=page.items.map(item=>({...item,operations:{...item.operations,edit:['draft','publish'].includes(item.status) && item.operations.edit,create:false,delete:false}}));
      return page;
    }
    catch { throw new CmsSourceError('SOURCE_UNAVAILABLE', 503); }
  }
  async detail(session: ValidatedSourceSession | null, resource: string, id: string): Promise<EditorDocument> {
    this.requireSession(session);
    this.requireResource(resource);
    try { if (!/^wp:[1-9][0-9]{0,14}$/.test(id) || !Number.isSafeInteger(Number(id.slice(3)))) throw new Error(); }
    catch { throw new CmsSourceError('INVALID_REQUEST', 400); }
    const ordinary=await this.ordinaryMode(session);
    const data = await this.request('weact/v1/next-cms/detail?' + new URLSearchParams({ resource, id: id.slice(3) }), session);
    return this.document(data, resource, id,this.allowsDraftPilot(session,resource),ordinary);
  }
  private document(data: unknown, resource: string, id: string,pilot=false,ordinary=false): EditorDocument {
    try {
      const summary = summaryValue(data, resource, this.writesEnabled || pilot || ordinary); if (summary.id !== id) throw new Error();
      if(pilot)summary.operations={...summary.operations,edit:summary.status==='draft' && summary.operations.edit,delete:false};
      if(ordinary)summary.operations={...summary.operations,edit:['draft','publish'].includes(summary.status) && summary.operations.edit,create:false,delete:false};
      const raw = record(data).html; if (typeof raw !== 'string') throw new Error();
      const trash=trashValue(record(data).trash,summary.resource,summary.status,this.writesEnabled && summary.operations.delete);
      const suppliedAt=record(data).scheduledAt;
      const validAt=suppliedAt===undefined || suppliedAt===null?null:utcSeconds(suppliedAt);
      const scheduledAt=summary.status==='future'?validAt:null;
      const visibility=visibilityValue(record(data).visibility,summary.resource,summary.status,this.writesEnabled && summary.operations.view,scheduledAt);
      if(summary.status==='trash'){
        // No historical body or photo is prepared, returned or loaded from a trash detail.
        lifecycleValue(record(data).lifecycle,summary.resource,summary.status,false);
        return {...summary,trash,visibility,scheduledAt,html:'',featuredPhoto:null,lifecycle:{publish:false,unpublish:false},compatibility:{editable:false,warnings:['휴지통에 있는 글입니다. 초안으로 복원한 뒤 내용을 확인할 수 있습니다.']}};
      }
      const prepared = prepareForEditor(raw, { resource: summary.resource, id: summary.id });
      const editable = summary.operations.edit && prepared.compatibility.editable;
      const lifecycle=lifecycleValue(record(data).lifecycle,summary.resource,summary.status,this.writesEnabled && editable);
      return { ...summary, lifecycle, trash, visibility, scheduledAt, ...(ordinary?{editingScope:'save-only' as const}:{}), ...(Object.hasOwn(record(data),'featuredPhoto')?{featuredPhoto:featuredPhotoValue(record(data).featuredPhoto,{resource:summary.resource,id:summary.id})}:{}), html: prepared.html, compatibility: { editable,
        warnings: editable ? prepared.compatibility.warnings : [...prepared.compatibility.warnings, '기존 자료를 읽기 전용으로 확인하고 있습니다. 저장 연결을 준비 중입니다.'] } };
    } catch { throw new CmsSourceError('SOURCE_UNAVAILABLE', 503); }
  }
  async visibility(input:unknown,session?:ValidatedSourceSession|null):Promise<EditorDocument> {
    if(!this.writesEnabled)throw new CmsSourceError('WRITE_DISABLED',503);
    this.requireSession(session??null);
    let validated;try{validated=visibilityInput(input);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
    const result=await this.request('weact/v1/next-cms/visibility',session!,undefined,validated);
    const document=this.document(result,validated.resource,validated.id);
    const expected=validated.intent==='private'?'private':validated.intent==='schedule'?'future':'draft';
    if(document.status!==expected || document.publicId===null || (validated.intent==='schedule' && document.scheduledAt!==validated.scheduledAt))throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    return document;
  }
  async trash(input:unknown,session?:ValidatedSourceSession|null):Promise<EditorDocument> {return this.trashTransition(input,session,'trash');}
  async untrash(input:unknown,session?:ValidatedSourceSession|null):Promise<EditorDocument> {return this.trashTransition(input,session,'untrash');}
  private async trashTransition(input:unknown,session:ValidatedSourceSession|null|undefined,operation:'trash'|'untrash'):Promise<EditorDocument> {
    if(!this.writesEnabled)throw new CmsSourceError('WRITE_DISABLED',503);
    this.requireSession(session??null);
    let validated;try{validated=trashInput(input);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
    const result=await this.request('weact/v1/next-cms/'+operation,session!,undefined,validated);
    const document=this.document(result,validated.resource,validated.id);
    if(document.status!==(operation==='trash'?'trash':'draft') || document.publicId===null)throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    return document;
  }

  async revisions(session:ValidatedSourceSession|null, resource:string, id:string):Promise<RevisionPage> {
    this.requireSession(session);this.requireResource(resource);
    try{ownerId(id);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
    const data=await this.request('weact/v1/next-cms/revisions?'+new URLSearchParams({resource,id:id.slice(3)}),session);
    try {
      return revisionPageValue(data,id,this.writesEnabled);
    }catch{throw new CmsSourceError('SOURCE_UNAVAILABLE',503);}
  }
  async revision(session:ValidatedSourceSession|null,resource:string,id:string,rid:number):Promise<RevisionDetail> {
    this.requireSession(session);this.requireResource(resource);
    try{ownerId(id);revisionId(rid);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
    const data=await this.request('weact/v1/next-cms/revision?'+new URLSearchParams({resource,id:id.slice(3),revisionId:String(rid)}),session);
    try{return revisionDetailValue(data,resource,id,rid,this.writesEnabled);}catch{throw new CmsSourceError('SOURCE_UNAVAILABLE',503);}
  }
  async restore(input:unknown,session?:ValidatedSourceSession|null):Promise<EditorDocument> {
    if(!this.writesEnabled)throw new CmsSourceError('WRITE_DISABLED',503);
    this.requireSession(session??null);
    let validated;try{validated=restoreInput(input);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
    const result=await this.request('weact/v1/next-cms/restore',session!,undefined,validated);
    const document=this.document(result,validated.resource,validated.id);
    if(!['draft','publish'].includes(document.status))throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    return document;
  }
  async save(input: unknown, session?: ValidatedSourceSession | null): Promise<EditorDocument> {
    const pilot=this.allowsDraftPilot(session);
    const ordinary=this.ordinaryContentConfigured;
    if (!this.writesEnabled && !pilot && !ordinary) throw new CmsSourceError('WRITE_DISABLED', 503);
    this.requireSession(session ?? null);
    if(ordinary){let raw;try{raw=record(input);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}if(Object.hasOwn(raw,'featuredMedia'))throw new CmsSourceError('FORBIDDEN',403);}
    let validated;
    try { validated = mutationInput(input); } catch { throw new CmsSourceError('INVALID_REQUEST',400); }
    if(ordinary){
      if(!['save','draft'].includes(validated.intent))throw new CmsSourceError('FORBIDDEN',403);
      return this.saveOrdinary({...validated,intent:'save'},session!);
    }
    if(pilot && (validated.resource!=='stories.rescue' || !['save','draft'].includes(validated.intent) || validated.featuredMedia!=null))throw new CmsSourceError('FORBIDDEN',403);
    // The existing draft editor's temporary-save button uses `draft`. Native
    // pilot authority independently requires an already-owned draft, so forward
    // the state-preserving command without opening lifecycle transitions.
    if(pilot && validated.intent==='draft')validated={...validated,intent:'save'};
    const result = await this.request('weact/v1/next-cms/save',session!,undefined,validated);
    if(pilot && !this.allowsDraftPilot(session))throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    const document=this.document(result, validated.resource, validated.id,pilot);
    if(pilot && (document.status!=='draft' || document.publicId===null))throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    const expected=validated.intent==='publish'?'publish':validated.intent==='save'?null:'draft';
    if((expected!==null && document.status!==expected) || (expected===null && !['draft','publish','private','future'].includes(document.status)))throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    return document;
  }
  private async saveOrdinary(input:ReturnType<typeof mutationInput>,session:ValidatedSourceSession):Promise<EditorDocument> {
    // The configured mode is not a grant. Refresh the native session and read
    // current object edit authority before the one fixed native POST.
    const current=await this.authenticate(session.cookie);
    if(current.actorId!==session.actorId)throw new CmsSourceError('FORBIDDEN',403);
    if(!await this.ordinaryMode(current))throw new CmsSourceError('WRITE_DISABLED',503);
    const path='weact/v1/next-cms/detail?'+new URLSearchParams({resource:input.resource,id:input.id.slice(3)});
    const before=this.document(await this.request(path,current),input.resource,input.id,false,true);
    if(!before.operations.edit || !before.compatibility.editable)throw new CmsSourceError('FORBIDDEN',403);
    const proposed=prepareForEditor(input.html,{resource:input.resource,id:input.id});
    if(!proposed.compatibility.editable)throw new CmsSourceError('UNSUPPORTED_CONTENT',422);
    // Do not reject a preflight version mismatch alone: a committed retry with
    // the same mutation UUID must reach native current-receipt arbitration.
    const saved=this.document(await this.request('weact/v1/next-cms/save',current,undefined,input),input.resource,input.id,false,true);
    const unchanged=['id','resource','source','sourceId','publicId','category','status','author','createdAt','publishedAt','publicUrl','scheduledAt','featuredPhoto'] as const;
    if(saved.version===input.version || saved.title!==input.title || saved.html!==proposed.html
      || unchanged.some(key=>JSON.stringify(saved[key])!==JSON.stringify(before[key])))throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    const finalSession=await this.authenticate(current.cookie);
    if(finalSession.actorId!==current.actorId)throw new CmsSourceError('FORBIDDEN',403);
    if(!await this.ordinaryMode(finalSession))throw new CmsSourceError('WRITE_DISABLED',503);
    const final=this.document(await this.request(path,finalSession),input.resource,input.id,false,true);
    if(!final.operations.edit || !final.compatibility.editable)throw new CmsSourceError('FORBIDDEN',403);
    if(final.version!==saved.version)throw new CmsSourceError('CONFLICT',409);
    if(final.title!==saved.title || final.html!==saved.html || final.modifiedAt!==saved.modifiedAt
      || unchanged.some(key=>JSON.stringify(final[key])!==JSON.stringify(saved[key])))throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    return final;
  }
  async create(input:unknown,session?:ValidatedSourceSession|null):Promise<EditorDocument> {
    const pilot=this.allowsDraftPilot(session);
    if(!this.writesEnabled && !pilot)throw new CmsSourceError('WRITE_DISABLED',503);
    this.requireSession(session??null);
    let validated;
    try{validated=createInput(input);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
    if(pilot && validated.resource!=='stories.rescue')throw new CmsSourceError('FORBIDDEN',403);
    const result=await this.request('weact/v1/next-cms/create',session!,undefined,validated);
    if(pilot && !this.allowsDraftPilot(session))throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    let id:string;
    try{
      const row=record(result);
      // A replay may return the current draft after subsequent edits.
      if(typeof row.id!=='string' || row.status!=='draft')throw new Error();
      id=row.id;
    }catch{throw new CmsSourceError('SOURCE_UNAVAILABLE',503);}
    const document=this.document(result,validated.resource,id,pilot);
    if(document.publicId===null)throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
    return document;
  }
}
