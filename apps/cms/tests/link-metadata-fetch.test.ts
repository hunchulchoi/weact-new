import {describe,expect,it} from 'vitest';
import {isPublicMetadataAddress,fetchPublicHtml,LinkMetadataFetchError} from '../src/server/link-metadata-fetch';
describe('metadata network address policy',()=>{
 it.each(['8.8.8.8','1.1.1.1','93.184.215.14','172.15.255.255','172.32.0.0','100.63.255.255','100.128.0.0','198.17.255.255','198.20.0.0'])('allows canonical public IPv4 %s',address=>expect(isPublicMetadataAddress(address)).toBe(true));
 it.each(['0.0.0.0','0.255.255.255','10.1.1.1','100.64.0.0','100.127.255.255','127.0.0.1','169.254.169.254','172.16.0.0','172.31.255.255','192.0.0.9','192.0.2.1','192.31.196.1','192.52.193.1','192.88.99.1','192.168.1.1','192.175.48.1','198.18.0.0','198.19.255.255','198.51.100.1','203.0.113.1','224.0.0.1','239.255.255.255','240.0.0.1','255.255.255.255','::1','::ffff:8.8.8.8','2001:4860:4860::8888','127.1','0177.0.0.1','2130706433','0x7f000001','8.8.8.8 ','8.8.8.8\n','256.1.1.1','1.2.3',''])('rejects reserved/mapped/ambiguous addresses %j',address=>expect(isPublicMetadataAddress(address)).toBe(false));
 it('rejects URL policy violations before any external request with a generic error',async()=>{
  for(const url of ['http://weact.org/','https://127.0.0.1/','https://weact.org:443/','https://actor:secret@weact.org/','https://weact.org/#fragment'])await expect(fetchPublicHtml(url)).rejects.toEqual(new LinkMetadataFetchError());
 });
 it('does not perform DNS for an already aborted caller',async()=>{
  const controller=new AbortController();controller.abort(new Error('private-token'));
  await expect(fetchPublicHtml('https://weact.org/',controller.signal)).rejects.toEqual(new LinkMetadataFetchError());
 });
});
