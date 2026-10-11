import {CmsSessionError} from '../application/cms-session-resolver';

export const OWNED_CMS_LOGOUT_COOKIE='__Host-weact-cms';
const HEADERS={'Cache-Control':'no-store','Pragma':'no-cache','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
type Revoke=(token:string)=>Promise<unknown>;
function clearCookie():string{return `${OWNED_CMS_LOGOUT_COOKIE}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Secure; HttpOnly; SameSite=Lax`;}
function cookie(request:Request):string|null{const raw=request.headers.get('cookie');if(!raw)return null;const values:string[]=[];for(const part of raw.split(';')){const at=part.indexOf('=');if(at>=0&&part.slice(0,at).trim()===OWNED_CMS_LOGOUT_COOKIE)values.push(part.slice(at+1).trim());}return values.length===1&&/^[a-f0-9]{64}$/.test(values[0]!)?values[0]!:null;}
function done(status=204,code?:string,expire=true):Response{const headers={...HEADERS,...(status===405?{Allow:'POST'}:{}),...(expire?{'Set-Cookie':clearCookie()}:{})};return status===204?new Response(null,{status,headers}):Response.json({error:{code:code??'SOURCE_UNAVAILABLE'}},{status,headers});}
export function createOwnedCmsLogoutHandler(options:{publicOrigin:string;revoke:Revoke}){
 const origin=new URL(options.publicOrigin);if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw new Error('Invalid CMS public origin');
 return async function handle(request:Request):Promise<Response>{
  if(request.method!=='POST')return done(405,'METHOD_NOT_ALLOWED',false);
  const url=new URL(request.url);if(url.origin!==origin.origin||url.pathname!=='/api/cms/logout'||url.search||url.hash)return done(400,'INVALID_REQUEST',false);
  if(request.headers.get('origin')!==origin.origin||request.headers.get('sec-fetch-site')==='cross-site')return done(403,'ORIGIN_FORBIDDEN',false);
  const token=cookie(request);if(!token)return done();
  try{await options.revoke(token);return done();}
  catch(error){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')return done();return done(503,'SOURCE_UNAVAILABLE');}
 };
}
