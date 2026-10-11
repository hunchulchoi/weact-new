import type {CmsResource,ContentPage,EditorDocument} from '@/contracts/cms';
const IDS=new Set(['about','volunteer','donate','stories.intro']);
export const FIXED_PAGE_MISSING='등록된 안내 페이지가 없습니다.';
export const FIXED_PAGE_AMBIGUOUS='안내 페이지가 여러 개입니다. 편집 대상을 확인해 주세요.';
export function isFixedPageResource(resource:CmsResource|undefined):boolean{return !!resource&&resource.type==='page'&&IDS.has(resource.id);}
/** Discovery is unfiltered and complete. A sorted first row is never a canonical choice. */
export function fixedPageCandidate(page:ContentPage,resource:string):string|null{
 if(!IDS.has(resource)||!page||!Array.isArray(page.items)||!Number.isSafeInteger(page.total)||page.total<0||page.total>5000||page.page!==1||page.perPage!==20||page.hasMore!==(page.total>20)||page.items.length!==Math.min(20,page.total))throw new Error('자료를 불러올 수 없습니다.');
 const ids=new Set<string>();
 for(const row of page.items){if(!row||row.source!=='wordpress'||typeof row.sourceId!=='number'||!Number.isSafeInteger(row.sourceId)||row.sourceId<1||row.id!=='wp:'+row.sourceId||row.resource!==resource||row.category!==null||row.operations?.view!==true||ids.has(row.id))throw new Error('자료를 불러올 수 없습니다.');ids.add(row.id);}
 if(page.total>1)throw new Error(FIXED_PAGE_AMBIGUOUS);
 return page.total===0?null:page.items[0].id;
}
export function fixedPageDocument(doc:EditorDocument,resource:CmsResource,id:string):EditorDocument{
 if(!isFixedPageResource(resource)||!resource.operations.view||!doc||doc.id!==id||doc.resource!==resource.id||doc.source!=='wordpress'||typeof doc.sourceId!=='number'||!Number.isSafeInteger(doc.sourceId)||doc.sourceId<1||doc.id!=='wp:'+doc.sourceId||doc.category!==null||doc.operations?.view!==true||typeof doc.operations.edit!=='boolean'||typeof doc.html!=='string'||typeof doc.title!=='string'||!/^sha256:[a-f0-9]{64}$/.test(doc.version)||typeof doc.compatibility?.editable!=='boolean'||!Array.isArray(doc.compatibility.warnings))throw new Error('자료를 불러올 수 없습니다.');
 return {...doc,operations:{...doc.operations,create:false,delete:false,edit:doc.operations.edit}};
}
