import 'server-only';
import {ownedCmsPublicOrigin} from './owned-cms-origin';

type QueryResult={rows:Record<string,unknown>[];rowCount:number|null};
type Query=(sql:string,values:readonly unknown[])=>Promise<QueryResult>;
const LEGACY_PATHS:Record<string,string>={
 '/base/board/act_read.php':'16',
 '/base/board/thehome_read.php':'18',
 '/base/board/press_read.php':'19',
 '/base/board/news_read.php':'7',
 '/default/board/donateHistory_read.php':'8',
};
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
function response(status:number):Response{return new Response(null,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}

/** Redirects only source article identities that still have a published Next read model. */
export async function legacyArticleRedirect(request:Request,query:Query):Promise<Response>{
 let url:URL;try{url=new URL(request.url);}catch{return response(404);}
 const board=LEGACY_PATHS[url.pathname];if(!board)return response(404);
 const allowed=new Set(['com_board_basic','com_board_idx','com_board_id']);
 if(url.searchParams.size!==3||[...url.searchParams.keys()].some(key=>!allowed.has(key)))return response(404);
 const basic=url.searchParams.getAll('com_board_basic'),indices=url.searchParams.getAll('com_board_idx'),boards=url.searchParams.getAll('com_board_id');
 if(basic.length!==1||basic[0]!=='read_form'||indices.length!==1||boards.length!==1||boards[0]!==board
  ||!/^[1-9][0-9]{0,15}$/.test(indices[0]!)||BigInt(indices[0]!)>BigInt(Number.MAX_SAFE_INTEGER))return response(404);
 const sourceUrl=`https://weactkorea.org${url.pathname}?com_board_basic=read_form&com_board_idx=${indices[0]}&com_board_id=${board}`;
 let rows:Record<string,unknown>[];
 try{
  rows=(await query(`SELECT c.content_id::text AS public_id,c.source_url
   FROM weact_cms.cms_legacy_content_catalog AS c
   WHERE c.source_url=$1 AND (
     (c.publication_status='published' AND (c.published_at IS NULL OR c.published_at<=statement_timestamp())
       AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_publications owned WHERE owned.content_id=c.content_id)
       AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_drafts draft WHERE draft.id=c.content_id AND draft.source='next'))
     OR EXISTS (SELECT 1 FROM weact_cms.cms_owned_publications owned
       WHERE owned.content_id=c.content_id AND owned.status='published'
         AND (owned.published_at IS NULL OR owned.published_at<=statement_timestamp()))
   ) LIMIT 2`,[sourceUrl])).rows;
 }catch{return response(503);}
 if(rows.length===0)return response(404);
 if(rows.length!==1)return response(503);
 const row=rows[0]!;
 if(typeof row.public_id!=='string'||!UUID.test(row.public_id)||row.source_url!==sourceUrl)return response(503);
 let origin:string;try{origin=ownedCmsPublicOrigin(process.env.WEACT_CMS_PUBLIC_ORIGIN??'https://weact-new.devfor.link');}catch{return response(503);}
 const target=new URL('/?content='+row.public_id,origin);
 return new Response(null,{status:301,headers:{Location:target.href,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
