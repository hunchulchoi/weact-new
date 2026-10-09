const SOURCE_ORIGIN = 'https://weact-new.devfor.link';
const RESOURCES = new Set([
  'about', 'volunteer', 'donate', 'stories.intro', 'stories.rescue',
  'stories.animal_updates', 'stories.press', 'stories.notice', 'stories.report',
]);
const DERIVATIVE = /^\/wp-json\/weact\/v1\/cms-media\/(0|[1-9][0-9]*)\/([1-9][0-9]*)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/v([1-9][0-9]*)\/([0-9a-f]{64})\/(card_320|card_640|detail_960|detail_1600)\.webp(?:\?_wpnonce=[A-Za-z0-9]{10})?$/;

function positiveId(value: string): boolean {
  return /^[1-9][0-9]*$/.test(value) && Number.isSafeInteger(Number(value));
}

/** Bind approved WordPress derivatives to an authorized editor document; never forward a nonce. */
export function editorMediaUrl(raw: string, context: { resource: string; id: string }): string | null {
  if (typeof raw !== 'string' || !raw || raw.length > 1600 || /[\\\u0000-\u0020\u007f-\u009f]/.test(raw)) return null;
  if (!context || typeof context.resource !== 'string' || !RESOURCES.has(context.resource)
    || typeof context.id !== 'string' || !context.id.startsWith('wp:') || !positiveId(context.id.slice(3))) return null;
  // Check the raw route, before URL parsing can normalize dot segments, escapes, ports or hosts.
  const path = raw.startsWith(SOURCE_ORIGIN + '/') ? raw.slice(SOURCE_ORIGIN.length) : raw;
  const match = DERIVATIVE.exec(path);
  if (!match) return null;
  const [, owner, attachment, uuid, version, sha, variant] = match;
  if ((owner !== '0' && !positiveId(owner!)) || !positiveId(attachment!) || !positiveId(version!)) return null;
  return '/api/cms/media?' + new URLSearchParams({
    resource: context.resource, id: context.id, attachment: attachment!, uuid: uuid!,
    version: version!, sha: sha!, variant: variant!,
  });
}

/** Accept only the canonical URL emitted above for the read-only client rendering pass. */
export function normalizeEditorMediaUrl(raw: string): string | null {
  if (typeof raw !== 'string' || raw.length > 1600 || !raw.startsWith('/api/cms/media?') || /[\\\u0000-\u0020\u007f-\u009f#]/.test(raw)) return null;
  const params = new URLSearchParams(raw.slice('/api/cms/media?'.length));
  const keys = ['resource','id','attachment','uuid','version','sha','variant'];
  if ([...params.keys()].length !== keys.length || keys.some(key => params.getAll(key).length !== 1)) return null;
  const attachment=params.get('attachment')!, version=params.get('version')!;
  if (!positiveId(attachment) || !positiveId(version)) return null;
  const derivative='/wp-json/weact/v1/cms-media/0/'+attachment+'/'+params.get('uuid')+'/v'+version+'/'+params.get('sha')+'/'+params.get('variant')+'.webp';
  const canonical=editorMediaUrl(derivative,{resource:params.get('resource')!,id:params.get('id')!});
  return canonical === raw ? canonical : null;
}
