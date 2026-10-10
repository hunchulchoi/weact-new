import sharp from 'sharp';
import {createHash} from 'node:crypto';
export const origin='https://weact-new.devfor.link',id='e1421946-9047-4c01-b648-994433365967',assetId='a1421946-9047-4c01-b648-994433365967';
export const cookie='wordpress_logged_in_'+'a'.repeat(32)+'=session';
export const session=()=>({actorId:7,cookie,restNonce:'abc1234567',expiresAt:Date.now()+300000});
export async function photoFixture(){
 const bytes=await sharp({create:{width:4,height:4,channels:3,background:'#228833'}}).webp().toBuffer();
 const manifest={sha:createHash('sha256').update(bytes).digest('hex'),width:4,height:4,byteSize:bytes.length};
 const item={assetId,assetVersion:2,alt:'동행\r\n🐶',processingStatus:'ready' as const,rightsStatus:'pending' as const,variants:{card_320:manifest,detail_960:manifest}};
 return {bytes,manifest,item,page:{id,version:7,items:[item]}};
}
export const auth=()=>Response.json({actor:{id:7,label:'운영자'},restNonce:'abc1234567',expiresAt:session().expiresAt});
export const webp=(bytes:Uint8Array,headers:Record<string,string>={})=>new Response(Uint8Array.from(bytes).buffer,{headers:{'content-type':'image/webp','content-length':String(bytes.length),...headers}});
