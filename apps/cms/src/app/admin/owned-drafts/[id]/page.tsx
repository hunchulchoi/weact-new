import {navigationQuery} from '@/lib/navigation-query';
import {OwnedDraftEditor} from '@/components/OwnedDraftEditor';
import {notFound,redirect} from 'next/navigation';
import {OWNED_DRAFT_RESOURCES,type OwnedDraftResource} from '@/contracts/owned-cms-draft';
export const dynamic='force-dynamic';
export const metadata={title:'활동 소식 수정'};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
type Props={params:Promise<{id:string}>;searchParams?:Promise<Record<string,string|string[]|undefined>>};
export default async function OwnedDraftPage({params,searchParams}:Props){
 const {id}=await params,query=navigationQuery(searchParams?await searchParams:{},["resource"]);
 if(!UUID.test(id))notFound();
 if(typeof query.resource!=='string'||!OWNED_DRAFT_RESOURCES.includes(query.resource as OwnedDraftResource)){
  redirect('/admin/owned-drafts/'+id+'?'+new URLSearchParams({resource:'stories.rescue'}));
 }
 if(Object.keys(query).some(key=>key!=='resource'))notFound();
 return <OwnedDraftEditor draftId={id} initialResource={query.resource as OwnedDraftResource}/>;
}
