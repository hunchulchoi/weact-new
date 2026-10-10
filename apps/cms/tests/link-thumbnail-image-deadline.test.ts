// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({sharp:vi.fn(),metadata:vi.fn(),toBuffer:vi.fn(),destroy:vi.fn(),timeout:vi.fn(),rotate:vi.fn(),resize:vi.fn(),webp:vi.fn()}));
vi.mock('sharp',()=>({default:mocks.sharp}));
import {normalizeLinkThumbnail,LinkThumbnailImageError} from '../src/server/link-thumbnail-image';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWNgaGj4DwADhAIAdZ7xugAAAABJRU5ErkJggg==','base64');
const webp=Buffer.from('UklGRjgAAABXRUJQVlA4ICwAAACQAQCdASoBAAEAAUAmJaACdLoAA5gA/vBTH+j64RZGX/7Gb/56P/z0f6hgAA==','base64');
beforeEach(()=>{
 vi.useRealTimers();for(const mock of Object.values(mocks))mock.mockReset();
 const pipeline={metadata:mocks.metadata,toBuffer:mocks.toBuffer,destroy:mocks.destroy,timeout:mocks.timeout,autoOrient:mocks.rotate,resize:mocks.resize,webp:mocks.webp};
 mocks.sharp.mockReturnValue(pipeline);for(const mock of [mocks.timeout,mocks.rotate,mocks.resize,mocks.webp])mock.mockReturnValue(pipeline);
 mocks.metadata.mockResolvedValue({format:'png',width:1,height:1});mocks.toBuffer.mockResolvedValue({data:webp,info:{format:'webp',width:1,height:1}});
});
afterEach(()=>vi.useRealTimers());
describe('thumbnail decoder deadline and configuration',()=>{
 it('sets strict native pixel/channel/warning bounds and strips metadata by default',async()=>{
  expect(await normalizeLinkThumbnail(png,'image/png')).toEqual(new Uint8Array(webp));
  expect(mocks.sharp.mock.calls[0]?.[1]).toEqual({failOn:'warning',limitInputPixels:16000000,limitInputChannels:4,unlimited:false,sequentialRead:true});
  expect(mocks.timeout).toHaveBeenCalledWith({seconds:3});expect(mocks.resize).toHaveBeenCalledWith({width:960,height:960,fit:'inside',withoutEnlargement:true});expect(mocks.webp).toHaveBeenCalledWith({quality:80,effort:3});expect(mocks.destroy).toHaveBeenCalled();
 });
 it('applies3s overall deadline even while native metadata queue stalls',async()=>{
  vi.useFakeTimers();mocks.metadata.mockImplementation(()=>new Promise<never>(()=>{}));const task=normalizeLinkThumbnail(png,'image/png').catch(error=>error);
  await vi.advanceTimersByTimeAsync(2999);expect(mocks.destroy).not.toHaveBeenCalled();await vi.advanceTimersByTimeAsync(1);expect(await task).toEqual(new LinkThumbnailImageError());expect(mocks.destroy).toHaveBeenCalled();expect(mocks.toBuffer).not.toHaveBeenCalled();
 });
 it('aborts output wait and never exposes raw native error details',async()=>{
  mocks.toBuffer.mockImplementation(()=>new Promise<never>(()=>{}));const controller=new AbortController(),task=normalizeLinkThumbnail(png,'image/png',controller.signal).catch(error=>error);await Promise.resolve();await Promise.resolve();controller.abort(new Error('private path'));expect(await task).toEqual(new LinkThumbnailImageError());
  mocks.metadata.mockRejectedValueOnce(new Error('raw native file://secret'));await expect(normalizeLinkThumbnail(png,'image/png')).rejects.toEqual(new LinkThumbnailImageError());
 });
 it.each([{format:'gif',width:1,height:1},{format:'png',width:8193,height:1},{format:'png',width:4001,height:4000},{format:'png',width:1,height:1,pages:2},{format:'png',width:1,height:1,delay:[100]},{format:'png',width:1,height:1,loop:0}])('fails closed on native metadata discrepancy %#',async metadata=>{mocks.metadata.mockResolvedValue(metadata);await expect(normalizeLinkThumbnail(png,'image/png')).rejects.toBeInstanceOf(LinkThumbnailImageError);expect(mocks.toBuffer).not.toHaveBeenCalled();});
});
