/** Only document-bound imported images can survive an editable round trip. */
export function legacyEditorImageUrl(context:{resource:string;id:string},ordinal:number):string {
 return '/api/cms/grid-thumbnail?'+new URLSearchParams({resource:context.resource,id:context.id,ordinal:String(ordinal)});
}
export function isLegacyEditorImageUrl(src:string,context?:{resource:string;id:string}):boolean{
 if(!context||!/^stories\.(rescue|animal_updates|press|notice|report)$/.test(context.resource)||!/^legacy:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(context.id))return false;
 const params=new URLSearchParams(src.split('?')[1]);const raw=params.get('ordinal');
 return raw!==null&&/^(0|[1-9][0-9]{0,3})$/.test(raw)&&src===legacyEditorImageUrl(context,Number(raw));
}
