import 'server-only';
import type { CmsResource, ContentPage, ContentSummary, CmsStatus, StoryCategory, VisibilityFlags } from '@/contracts/cms';
export const RESOURCE_IDS = ['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'] as const;
export const STATUSES = ['publish','draft','private','pending','future','trash','archived','hidden'] as const;
export const SORTS = ['modified_desc','modified_asc','published_desc','title_asc','title_desc'] as const;
const PUBLIC_ORIGIN = 'https://weact-new.devfor.link';
export function record(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Invalid source shape');
  return v as Record<string, unknown>;
}
export function textValue(v: unknown, max = 1000): string {
  if (typeof v !== 'string' || v.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)) throw new Error('Invalid source text');
  return v;
}
export function resourceId(v: unknown): string {
  if (typeof v !== 'string' || !RESOURCE_IDS.includes(v as typeof RESOURCE_IDS[number])) throw new Error('Invalid source resource');
  return v;
}
export function actorValue(v: unknown): { id: number; label: string } {
  const row = record(v);
  if (!Number.isSafeInteger(row.id) || (row.id as number) < 1) throw new Error('Invalid source actor');
  return { id: row.id as number, label: textValue(row.label, 200) };
}
function operations(v: unknown, allowWrite = false, allowCreate = false) {
  const row = record(v);
  if (row.view !== true || ['create','edit','delete'].some(k => typeof row[k] !== 'boolean')) throw new Error('Invalid source permission');
  return { view: true, create: allowWrite && allowCreate && row.create === true, edit: allowWrite && row.edit === true, delete: allowWrite && row.delete === true };
}
function publicLocation(id: string): string {
  if (id.startsWith('stories.') && id !== 'stories.intro') return PUBLIC_ORIGIN + '/?view=stories&tab=' + id.slice(8);
  return PUBLIC_ORIGIN + '/?view=' + (id === 'stories.intro' ? 'stories' : id);
}
export function workspaceValue(v: unknown, allowWrite = false) {
  const row = record(v);
  if (!Array.isArray(row.resources) || row.resources.length > RESOURCE_IDS.length || typeof row.writesEnabled !== 'boolean') throw new Error('Invalid source workspace');
  const ids = new Set<string>();
  const resources: CmsResource[] = row.resources.map(value => {
    const r = record(value); const id = resourceId(r.id);
    if (ids.has(id)) throw new Error('Duplicate source resource'); ids.add(id);
    const type = id.startsWith('stories.') && id !== 'stories.intro' ? 'stories' : 'page';
    if (r.type !== type) throw new Error('Invalid source resource type');
    return { id, label: textValue(r.label, 200), group: textValue(r.group, 200), type, placement: textValue(r.placement, 500),
      publicUrl: publicLocation(id), operations: operations(r.operations, allowWrite, row.writesEnabled===true && type==='stories') };
  });
  return { actor: actorValue(row.actor), resources, writesEnabled: allowWrite && row.writesEnabled === true };
}
function dateValue(v: unknown): string | null {
  if (v === null) return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v) || !Number.isFinite(Date.parse(v))
    || new Date(v).toISOString().replace('.000Z','Z') !== v) throw new Error('Invalid source date');
  return v;
}
export function summaryValue(v: unknown, expectedResource: string, allowWrite = false): ContentSummary {
  const row = record(v); const resource = resourceId(row.resource);
  if (resource !== expectedResource || row.source !== 'wordpress' || !Number.isSafeInteger(row.sourceId) || (row.sourceId as number) < 1
    || row.id !== `wp:${row.sourceId}` || !STATUSES.includes(row.status as CmsStatus)) throw new Error('Invalid source identity');
  const publicId = row.publicId;
  if (publicId !== null && (typeof publicId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(publicId))) throw new Error('Invalid source UUID');
  const category = resource.startsWith('stories.') && resource !== 'stories.intro' ? resource.slice(8) as StoryCategory : null;
  if (row.category !== category || typeof row.version !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(row.version)) throw new Error('Invalid source version');
  // Construct public links from known identity, never a private preview or source-supplied URL.
  if (row.publicUrl !== null) textValue(row.publicUrl, 2000);
  const publicUrl = row.publicUrl === null || row.status !== 'publish' ? null : category
    ? (publicId ? PUBLIC_ORIGIN + '/?content=' + publicId : null) : publicLocation(resource);
  return { id: row.id as string, source: 'wordpress', sourceId: row.sourceId as number, publicId: publicId as string | null, resource,
    title: textValue(row.title, 10000), status: row.status as CmsStatus, category, author: row.author === null ? null : textValue(row.author, 200),
    createdAt: dateValue(row.createdAt), modifiedAt: dateValue(row.modifiedAt), publishedAt: dateValue(row.publishedAt),
    publicUrl, version: row.version, operations: {...operations(row.operations, allowWrite),...(row.status==='trash'?{edit:false}:{})} };
}
/** Trash is separate native authority, narrowed to the current lifecycle and local write gate. */
export function trashValue(value:unknown,resource:string,status:CmsStatus,allowed:boolean):{trash:boolean;untrash:boolean} {
  if(value===undefined)return {trash:false,untrash:false};
  const row=record(value),keys=Object.keys(row);
  if(keys.length!==2 || keys.some(key=>!['trash','untrash'].includes(key)) || typeof row.trash!=='boolean' || typeof row.untrash!=='boolean')throw new Error('Invalid source trash permission');
  const enabled=allowed && resource.startsWith('stories.') && resource!=='stories.intro';
  return {trash:enabled && ['draft','publish'].includes(status) && row.trash,untrash:enabled && status==='trash' && row.untrash};
}
/** State-only native grants are independent of ordinary editor permissions. */
export function visibilityValue(value:unknown,resource:string,status:CmsStatus,allowed:boolean,scheduledAt:string|null):VisibilityFlags {
  if(value===undefined)return {private:false,draft:false,schedule:false,cancelSchedule:false};
  const row=record(value),keys=['private','draft','schedule','cancelSchedule'];
  if(Object.keys(row).length!==keys.length || Object.keys(row).some(key=>!keys.includes(key)) || keys.some(key=>typeof row[key]!=='boolean'))throw new Error('Invalid source visibility');
  const enabled=allowed && resource.startsWith('stories.') && resource!=='stories.intro';
  return {private:enabled && ['draft','publish'].includes(status) && row.private===true,draft:enabled && status==='private' && row.draft===true,
    schedule:enabled && status==='draft' && row.schedule===true,cancelSchedule:enabled && status==='future' && scheduledAt!==null && row.cancelSchedule===true};
}
/** Lifecycle grants are online source authority, additionally narrowed to this editor's state. */
export function lifecycleValue(value:unknown,resource:string,status:CmsStatus,editable:boolean):{publish:boolean;unpublish:boolean} {
  if(value===undefined)return {publish:false,unpublish:false};
  const row=record(value),keys=Object.keys(row);
  if(keys.length!==2 || keys.some(key=>!['publish','unpublish'].includes(key))
    || typeof row.publish!=='boolean' || typeof row.unpublish!=='boolean')throw new Error('Invalid source lifecycle');
  const enabled=editable && resource.startsWith('stories.') && resource!=='stories.intro';
  return {publish:enabled && status==='draft' && row.publish,unpublish:enabled && status==='publish' && row.unpublish};
}
export function pageValue(v: unknown, resource: string, page: number, perPage: number, allowWrite = false): ContentPage {
  const row = record(v);
  if (!Array.isArray(row.items) || row.items.length > perPage || !Number.isSafeInteger(row.total) || (row.total as number) < 0
    || row.page !== page || row.perPage !== perPage || row.hasMore !== (page * perPage < (row.total as number))) throw new Error('Invalid source pagination');
  const items = row.items.map(item => summaryValue(item, resource, allowWrite));
  if (new Set(items.map(item => item.id)).size !== items.length || items.length !== Math.min(perPage, Math.max(0,(row.total as number) - (page-1)*perPage))) throw new Error('Invalid source page length');
  return { items, total: row.total as number, page, perPage, hasMore: row.hasMore as boolean };
}
