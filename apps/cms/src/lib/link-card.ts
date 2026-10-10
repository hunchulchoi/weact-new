/** Static metadata only. This protocol never resolves DNS or fetches the supplied URL. */
export interface NormalizedLinkCard {
  url: string;
  title: string;
  source: string;
  provider: 'youtube' | 'web';
  videoId: string | null;
}
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const SHORTCODE = /\[(?:\/?[a-z][\w-]*)(?:\s|\])/i;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set(['youtu.be','youtube.com','www.youtube.com','m.youtube.com']);

export function normalizeLinkCard(input: string, titleInput: string): NormalizedLinkCard | null {
  if (typeof input !== 'string' || typeof titleInput !== 'string' || !input.isWellFormed() || !titleInput.isWellFormed()) return null;
  if (!input || input.length > 2048 || /\s/.test(input) || CONTROL.test(input) || /[\\#]/.test(input) || /%(?![a-f\d]{2})/i.test(input) || /%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i.test(input)) return null;
  if (CONTROL.test(titleInput) || /[<>]/.test(titleInput) || SHORTCODE.test(titleInput)) return null;
  const title = titleInput.trim();
  if (!title || title.length > 300) return null;
  // URL.port discards an explicit default :443, so inspect the original authority first.
  const authority = /^https:\/\/([^/?#]+)/i.exec(input)?.[1];
  if (!authority || /[:@]/.test(authority)) return null;
  let parsed: URL;
  try { parsed = new URL(input); } catch { return null; }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port || parsed.hash) return null;
  const host = parsed.hostname;
  const labels = host.split('.');
  if (host.length > 253 || labels.length < 2 || labels.some(label=>label.length > 63 || !/^[a-z\d](?:[a-z\d-]*[a-z\d])?$/.test(label))) return null;
  if (/^\d+(?:\.\d+){3}$/.test(host) || /(?:^|\.)(?:localhost|local|internal|test|invalid|example)$/.test(host)) return null;
  let provider: NormalizedLinkCard['provider'] = 'web';
  let videoId: string | null = null;
  if (YOUTUBE_HOSTS.has(host)) {
    if (host === 'youtu.be') videoId = /^\/([A-Za-z0-9_-]{11})$/.exec(parsed.pathname)?.[1] ?? null;
    else if (parsed.pathname === '/watch') {
      const ids = parsed.searchParams.getAll('v');
      if (ids.length === 1) videoId = ids[0]!;
    } else videoId = /^\/(?:shorts|embed)\/([A-Za-z0-9_-]{11})$/.exec(parsed.pathname)?.[1] ?? null;
    if (!videoId || !VIDEO_ID.test(videoId)) return null;
    parsed = new URL('https://www.youtube.com/watch?v=' + videoId);
    provider = 'youtube';
  }
  if (parsed.href.length > 2048) return null;
  return { url: parsed.href, title, source: parsed.hostname, provider, videoId };
}
