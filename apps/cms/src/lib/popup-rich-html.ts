import sanitizeHtml from 'sanitize-html';
export const POPUP_MEDIA_SRC=/^\/api\/cms\/popup-media\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\?variant=(card_320|card_640|detail_960|detail_1600)&sha=([a-f0-9]{64})$/;
export function sanitizePopupHtml(html:string):string{
 if(!html.isWellFormed()||new TextEncoder().encode(html).length>65536)throw new Error('Popup body is too large');
 return sanitizeHtml(html,{allowedTags:['p','h2','h3','strong','b','em','i','u','s','br','ul','ol','li','blockquote','a','img'],allowedAttributes:{'*':['style'],a:['href'],img:['src','alt','title']},allowedStyles:{'*':{'text-align':[/^(left|center|right)$/]}},allowedSchemes:['https'],allowProtocolRelative:false,
  transformTags:{img:(_tag,attrs)=>({tagName:'img',attribs:POPUP_MEDIA_SRC.test(attrs.src??'')?{src:attrs.src!,alt:attrs.alt??''}:{} as Record<string,string>})},exclusiveFilter:frame=>frame.tag==='img'&&!frame.attribs.src});
}
export function popupHtmlImages(html:string):Array<{assetId:string;variant:string;sha:string;src:string}>{
 const images:Array<{assetId:string;variant:string;sha:string;src:string}>=[];
 sanitizeHtml(html,{allowedTags:['img'],allowedAttributes:{img:['src']},transformTags:{img:(tag,attrs)=>{const src=attrs.src??'',match=POPUP_MEDIA_SRC.exec(src);if(match)images.push({assetId:match[1]!,variant:match[2]!,sha:match[3]!,src});return{tagName:tag,attribs:attrs};}}});
 if(images.length>20)throw new Error('Too many popup images');return images;
}
