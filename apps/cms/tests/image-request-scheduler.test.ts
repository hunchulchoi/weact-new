import {afterEach,describe,it,expect,vi} from 'vitest';
import {acquireImageRequest} from '@/lib/image-request-scheduler';
let releases:Array<()=>void>=[];
function job(start:()=>void){const release=acquireImageRequest(start);releases.push(release);return release;}
afterEach(()=>{releases.forEach(release=>release());releases=[];});
describe('same-module3 image request FIFO slots',()=>{
 it('starts3 only, queues the rest and releases in FIFO order',()=>{const order:number[]=[];const first=job(()=>order.push(1));job(()=>order.push(2));job(()=>order.push(3));job(()=>order.push(4));job(()=>order.push(5));expect(order).toEqual([1,2,3]);first();expect(order).toEqual([1,2,3,4]);first();expect(order).toEqual([1,2,3,4]);releases[1]();expect(order).toEqual([1,2,3,4,5]);});
 it('removes canceled queued jobs without consuming another active token',()=>{const order:number[]=[];const active=job(()=>order.push(1));job(()=>order.push(2));job(()=>order.push(3));const canceled=job(()=>order.push(4));job(()=>order.push(5));canceled();expect(order).toEqual([1,2,3]);active();expect(order).toEqual([1,2,3,5]);});
 it('contains a failed startup callback and does not starve another queued request',()=>{const active=job(()=>{});job(()=>{});job(()=>{});job(()=>{throw new Error('failed startup');});const next=vi.fn();job(next);active();expect(next).toHaveBeenCalledTimes(1);});
});
