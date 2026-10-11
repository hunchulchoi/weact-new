import 'server-only';
import {AnimalManagementServiceError} from '../application/animal-management-service';
import {CmsSessionError} from '../application/cms-session-resolver';
import {readOwnedCmsSessionToken} from './owned-cms-session-http';
import {animalManagementRuntime} from './animal-management-runtime';
import {PublicAnimalPhotoSource} from './public-animal-photo-source';
import {PublicContentSourceError} from './public-content-error';
import {loadNativeCmsConfig} from './native-cms-config';

const HEADERS={'Cache-Control':'private, no-store','Pragma':'no-cache','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const response=(status:number,code:string,extra:HeadersInit={})=>Response.json({error:{code}},{status,headers:{...HEADERS,...extra}});
type Owner=string|Promise<{id:string}>;
type GallerySource={gallery(id:string,signal?:AbortSignal):Promise<{publicId:string;galleryVersion:string;photos:{position:number;alt:string;width:number;height:number}[]}>};
type Dependencies={config?:()=>{publicOrigin:string};detail?:(token:string,id:string)=>Promise<{id:string;version:number}>;sourceFactory?:(origin:string)=>GallerySource};

export function createAnimalManagementPhotosHandler(deps:Dependencies={}){
 return async function handle(request:Request,owner:Owner):Promise<Response>{
  if(request.method!=='GET')return response(405,'METHOD_NOT_ALLOWED',{Allow:'GET'});
  try{
   const config=(deps.config??loadNativeCmsConfig)(),url=new URL(request.url),id=typeof owner==='string'?owner:(await owner).id;
   if(url.origin!==config.publicOrigin||!UUID.test(id)||url.pathname!=='/api/cms/animals/'+id+'/photos'||url.hash||url.searchParams.size!==1||url.searchParams.get('version')===null||url.search!=='?version='+url.searchParams.get('version')||!/^[1-9][0-9]{0,15}$/.test(url.searchParams.get('version')!))return response(400,'INVALID_REQUEST');
   const token=readOwnedCmsSessionToken(request);if(!token)return response(401,'AUTH_REQUIRED');
   const version=Number(url.searchParams.get('version'));
   const detail=await (deps.detail??animalManagementRuntime.detail)(token,id);
   if(detail.id!==id)return response(503,'SOURCE_UNAVAILABLE');if(detail.version!==version)return response(409,'CONFLICT');
   let gallery:null|Awaited<ReturnType<GallerySource['gallery']>>;
   try{gallery=await (deps.sourceFactory??(origin=>new PublicAnimalPhotoSource(origin)))(config.publicOrigin).gallery(id,request.signal);}
   catch(error){if(error instanceof PublicContentSourceError&&error.code==='NOT_FOUND')gallery=null;else throw error;}
   return Response.json({id,version,gallery},{headers:HEADERS});
  }catch(error){
   if(error instanceof CmsSessionError)return response(error.status,error.code);
   if(error instanceof AnimalManagementServiceError)return response(error.status,error.code);
   if(error instanceof PublicContentSourceError)return response(error.status,error.code);
   return response(503,'SOURCE_UNAVAILABLE');
  }
 };
}
export const animalManagementPhotosRequest=createAnimalManagementPhotosHandler();
