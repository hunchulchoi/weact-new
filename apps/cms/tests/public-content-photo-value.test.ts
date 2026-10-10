// @vitest-environment node
import {describe,it,expect} from 'vitest';
import {publicContentPhotoInput,publicContentPhotoValue,publicContentPhotoJson} from '@/server/public-content-photo-value';
const publicId='abcdef12-1234-4234-8234-123456789012',documentVersion='sha256:'+'a'.repeat(64);
const input=()=>({publicId,documentVersion,variant:'card_320' as const});
const receipt=()=>({...input(),owner:12,attachment:91,uuid:'bbcdef12-1234-4234-8234-123456789012',assetVersion:2,sha:'b'.repeat(64),width:4,height:6,byteSize:80,alt:'구조 사진'});
describe('strict anonymous public photo identity and metadata',()=>{
 it('validates the exact current document identity and keeps portrait geometry',()=>{
  expect(publicContentPhotoInput(input())).toEqual(input());expect(publicContentPhotoValue(receipt(),input())).toEqual(receipt());
 });
 it.each([{url:'https://evil/'},{publicId:publicId.toUpperCase()},{documentVersion:'a'.repeat(64)},{variant:'detail_960'},{cookie:'PRIVATE'},{owner:12}])('rejects arbitrary input fields or malformed identity %j',patch=>expect(()=>publicContentPhotoInput({...input(),...patch})).toThrow());
 it.each([{owner:0},{owner:1.5},{owner:9007199254740992},{attachment:'91'},{assetVersion:0},{uuid:'https://evil/'},{sha:'A'.repeat(64)},{width:321},{height:16385},{byteSize:11},{byteSize:20971521},{alt:'\ud800'},{alt:'bad\u0000'},{alt:'🐕'.repeat(501)},{alt:'x'.repeat(2001)},{url:'https://evil/'},{key:'PRIVATE'},{publicId:'22345678-1234-4234-8234-123456789012'},{variant:'card_640'}])('rejects malformed receipt authority or bounds %j',patch=>expect(()=>publicContentPhotoValue({...receipt(),...patch},input())).toThrow());
 it('allows card640 and maximum supported dimensions without imposing animal-square rules',()=>{
  const value={...input(),variant:'card_640' as const};expect(publicContentPhotoValue({...receipt(),...value,width:640,height:16384,byteSize:20971520,alt:'문자\t\r\n<literal>'},value)).toMatchObject({width:640,height:16384});
 });
 it('retains a valid but newer document version for the source conflict check',()=>{
  const value={...receipt(),documentVersion:'sha256:'+'c'.repeat(64)};expect(publicContentPhotoValue(value,input()).documentVersion).toBe(value.documentVersion);
 });
 it('rejects float/scientific native integer lexemes, escaped duplicate keys and malformed UTF8',()=>{
  for(const raw of ['{"owner":12.0}','{"owner":12e0}','{"owner":12,"ow\\u006eer":13}','{"x":{"width":1,"width":2}}'])expect(()=>publicContentPhotoJson(new TextEncoder().encode(raw))).toThrow();
  expect(()=>publicContentPhotoJson(new Uint8Array([0xff]))).toThrow();expect(()=>publicContentPhotoJson(new TextEncoder().encode('\ufeff{}'))).toThrow();
  expect(publicContentPhotoJson(new TextEncoder().encode('{"alt":"owner:12.0","owner":12}'))).toEqual({alt:'owner:12.0',owner:12});
 });
});
