import 'server-only';
import sharp from 'sharp';
import type {OwnedCmsImageProcessor,ProcessedCmsImage} from '../application/owned-cms-media-service';
import type {OwnedCmsMediaMime,OwnedCmsMediaVariant} from '../contracts/owned-cms-media';

const MAX_PIXELS=40_000_000,MAX_EDGE=16_384;
const VARIANTS:ReadonlyArray<{name:OwnedCmsMediaVariant;size:number;fit:'cover'|'inside'}>=[
 {name:'card_320',size:320,fit:'cover'},{name:'card_640',size:640,fit:'cover'},
 {name:'detail_960',size:960,fit:'inside'},{name:'detail_1600',size:1600,fit:'inside'},
];
const FORMAT:Record<OwnedCmsMediaMime,string>={'image/jpeg':'jpeg','image/png':'png','image/webp':'webp'};
function invalid():never{throw new Error('Unsupported CMS image');}
function view(input:Uint8Array):Buffer{return Buffer.from(input.buffer,input.byteOffset,input.byteLength);}
/** Re-encodes to remove source metadata, validates decode limits and creates fixed WebP variants. */
export class OwnedCmsSharpImageProcessor implements OwnedCmsImageProcessor{
 async process(bytes:Uint8Array,mimeType:OwnedCmsMediaMime):Promise<ProcessedCmsImage>{
  if(!ArrayBuffer.isView(bytes)||bytes.byteLength<12||bytes.byteLength>20*1024*1024||!FORMAT[mimeType])return invalid();
  const input=Buffer.from(bytes),options={limitInputPixels:MAX_PIXELS,limitInputChannels:4,animated:false,failOn:'warning' as const,sequentialRead:true};
  const decoder=sharp(input,options).timeout({seconds:10}),meta=await decoder.metadata();
  if(meta.format!==FORMAT[mimeType]||!Number.isSafeInteger(meta.width)||!Number.isSafeInteger(meta.height)||meta.width!<1||meta.height!<1||meta.width!>MAX_EDGE||meta.height!>MAX_EDGE||meta.width!*meta.height!>MAX_PIXELS||(meta.pages??1)!==1)return invalid();
  const originalOutput=sharp(input,options).rotate().timeout({seconds:10});
  const original=await (mimeType==='image/jpeg'?originalOutput.jpeg({quality:92,mozjpeg:true}):mimeType==='image/png'?originalOutput.png({compressionLevel:9}):originalOutput.webp({quality:90,effort:4})).toBuffer({resolveWithObject:true});
  if(original.data.length<12||original.data.length>20*1024*1024)return invalid();
  const variants={} as ProcessedCmsImage['variants'];
  for(const variant of VARIANTS){const result=await sharp(original.data,options).timeout({seconds:10}).rotate().resize(variant.size,variant.size,{fit:variant.fit,withoutEnlargement:true}).webp({quality:82,effort:4}).toBuffer({resolveWithObject:true});
   if(result.data.length<12||result.data.length>20*1024*1024||result.info.width<1||result.info.width>1600||result.info.height<1||result.info.height>16_384||result.info.width*result.info.height>MAX_PIXELS)return invalid();
   variants[variant.name]={bytes:result.data,mimeType:'image/webp',width:result.info.width,height:result.info.height};}
  return {original:{bytes:original.data,mimeType,extension:mimeType==='image/jpeg'?'jpg':mimeType==='image/png'?'png':'webp'},variants};
 }
}
