import sanitizeHtml from 'sanitize-html';
/** Animal body contains text formatting only; photos are managed separately. */
export function sanitizeAnimalHtml(html:string):string {
 if(typeof html!=='string'||!html.isWellFormed()||new TextEncoder().encode(html).length>65536)throw new Error('Invalid animal body');
 return sanitizeHtml(html,{allowedTags:['p','h2','h3','strong','b','em','i','u','s','br','ul','ol','li','blockquote','a'],allowedAttributes:{'*':['style'],a:['href']},allowedStyles:{'*':{'text-align':[/^(left|center|right)$/]}},allowedSchemes:['https'],allowProtocolRelative:false});
}
