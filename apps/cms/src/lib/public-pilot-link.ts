/** Only exact relative Cms::link destinations can select a pilot route. No URL
 * parsing, decoded aliases, native origins, query forwarding or fallback.
 */
export function publicPilotLink(raw:unknown):string{
 if(typeof raw!=='string')throw new Error('Invalid public pilot link');
 const content=/^\/\?content=([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(raw);
 if(content&&content[0]===raw)return '/public/content/'+content[1];
 const page=/^\/\?view=(about|volunteer|donate|stories)$/.exec(raw);
 if(page&&page[0]===raw)return '/public/pages/'+page[1];
 throw new Error('Invalid public pilot link');
}
