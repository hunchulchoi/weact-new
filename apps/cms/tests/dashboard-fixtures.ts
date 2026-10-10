import {vi} from 'vitest';
import {nameCookie,nameEnvironment,nameSession,nameOrigin} from './animal-name-fixtures';
export {nameCookie as dashboardCookie,nameEnvironment as dashboardEnvironment,nameOrigin as dashboardOrigin};
export const dashboardTime='2026-10-10T12:00:00Z';
export const dashboardCounts={total:10,inCare:7,adopted:3,underReview:2};
export const dashboardIds=['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
const ops={view:true,create:false,edit:false,delete:false};
export function dashboardResource(id='stories.rescue'){return {id,label:id,group:'소식',type:id==='about'||id==='stories.intro'?'page':'stories',placement:'활동 소식',publicUrl:null,operations:{...ops}};}
export function dashboardItem(resource='stories.rescue',n=10){return {id:'wp:'+n,source:'wordpress',sourceId:n,publicId:null,resource,title:'소식',status:'draft',category:resource.slice(8),author:null,createdAt:null,modifiedAt:dashboardTime,publishedAt:null,publicUrl:null,version:'sha256:'+'b'.repeat(64),operations:{...ops}};}
export function dashboardWorkspace(){return {actor:{id:7,label:'운영자'},resources:dashboardIds.map(id=>dashboardResource(id)),writesEnabled:false};}
export function dashboardBootstrap(){return {actor:{id:7,label:'운영자'},restNonce:'abc1234567',expiresAt:nameSession().expiresAt};}
export type DashboardFixtureOptions={cms?:number;animal?:number;workspace?:number;summary?:number;items?:number;summaryBody?:string;lateCms?:number;lateAnimal?:number;changedResources?:boolean;changedLabel?:boolean;animalActor?:number};
export function dashboardFetch(options:DashboardFixtureOptions={}){
 let cmsAuth=0,animalAuth=0,workspaceReads=0;
 return vi.fn(async(url:string,_init:RequestInit)=>{
  const u=new URL(url);let status=200,body:unknown;
  if(u.searchParams.get('action')==='weact_cms_session'){cmsAuth++;status=(cmsAuth>1?options.lateCms:options.cms)??200;body=dashboardBootstrap();}
  else if(u.searchParams.get('action')==='weact_animal_session'){animalAuth++;status=(animalAuth>1?options.lateAnimal:options.animal)??200;body={...dashboardBootstrap(),actor:{id:options.animalActor??7,label:animalAuth>1&&options.changedLabel?'다른 이름':'운영자'}};}
  else if(u.pathname.endsWith('/workspace')){workspaceReads++;status=options.workspace??200;const ws=dashboardWorkspace();if(workspaceReads>1&&options.changedResources)ws.resources=ws.resources.slice(1);body=ws;}
  else if(u.pathname.endsWith('/items')){status=options.items??200;body={items:[dashboardItem(u.searchParams.get('resource')!)],total:1,page:1,perPage:5,hasMore:false};}
  else if(u.pathname.endsWith('/animal-dashboard')){status=options.summary??200;if(options.summaryBody!==undefined)return new Response(options.summaryBody,{status,headers:{'Content-Type':'application/json'}});body={counts:dashboardCounts,asOf:dashboardTime};}
  else throw new Error('Unexpected test route');
  return Response.json(status===200?body:{private:'SQL COOKIE NONCE'},{status});
 });
}
