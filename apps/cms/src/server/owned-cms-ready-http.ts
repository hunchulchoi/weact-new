const HEADERS={'Cache-Control':'no-store','Pragma':'no-cache','X-Content-Type-Options':'nosniff'};
export function createOwnedCmsReadyHandler(options:{probe:()=>Promise<boolean>}){
 return async function ready():Promise<Response>{
  try{if(await options.probe()===true)return Response.json({status:'ready',application:'weact-cms',storage:'postgres'},{headers:HEADERS});}
  catch{/* A readiness probe exposes no infrastructure exception. */}
  return Response.json({status:'unavailable',application:'weact-cms'},{status:503,headers:HEADERS});
 };
}
