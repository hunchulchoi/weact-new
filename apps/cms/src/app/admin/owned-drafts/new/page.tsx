import {navigationQuery} from '@/lib/navigation-query';
import {OwnedDraftEditor} from '@/components/OwnedDraftEditor';
import {notFound} from 'next/navigation';
import {OWNED_DRAFT_RESOURCES,type OwnedDraftResource} from '@/contracts/owned-cms-draft';
export const dynamic='force-dynamic';
export const metadata={title:'활동 소식 작성'};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export default async function NewOwnedDraftPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}={}){
 const query=navigationQuery(searchParams?await searchParams:{},["id","resource"]);
 if(!query||typeof query!=='object'||Array.isArray(query)||Object.keys(query).some(key=>key!=='id'&&key!=='resource'))notFound();
 if(!Object.hasOwn(query,'id')&&!Object.hasOwn(query,'resource'))return <OwnedDraftEditor/>;
 if(Object.keys(query).length!==2||typeof query.id!=='string'||!UUID.test(query.id)||typeof query.resource!=='string'||!OWNED_DRAFT_RESOURCES.includes(query.resource as OwnedDraftResource))notFound();
 return <OwnedDraftEditor draftId={query.id} initialResource={query.resource as OwnedDraftResource}/>;
}
