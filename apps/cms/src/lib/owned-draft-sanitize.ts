import sanitizeHtml from 'sanitize-html';
/** Keep editor structure and signed photo identifiers; discard executable HTML at storage. */
export function sanitizeOwnedDraftHtml(body:string):string{
 return sanitizeHtml(body,{
  allowedTags:['p','h2','h3','strong','b','em','i','u','s','del','strike','code','pre','br','ul','ol','li','blockquote','hr','table','thead','tbody','tfoot','tr','td','th','figure','figcaption','img','div','span','a','aside'],
  allowedAttributes:{'*':['style'],a:['href'],ol:['start','type'],table:['data-weact-table'],td:['colspan','rowspan'],th:['colspan','rowspan'],figure:['data-owned-cms-photo','data-asset-id','data-asset-version','data-variants'],img:['src','srcset','sizes','alt'],div:['data-owned-cms-gallery'],aside:['data-weact-link-card','data-fetched-at']},
  allowedStyles:{'*':{'text-align':[/^(left|center|right|justify)$/]}},
  allowedSchemes:['https','http'],allowProtocolRelative:false,
  transformTags:{img:(tagName,attrs)=>({tagName,attribs:attrs.src?.startsWith('/api/cms/owned-media/')?attrs:{}})},
 });
}
