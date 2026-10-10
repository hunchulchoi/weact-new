'use client';
type Job={start:()=>void;state:'queued'|'active'|'released'};
const active=new Set<Job>(),queued:Job[]=[];let draining=false;
function release(job:Job){
 if(job.state==='released')return;
 if(job.state==='active')active.delete(job);else{const index=queued.indexOf(job);if(index>=0)queued.splice(index,1);}
 job.state='released';drain();
}
function drain(){
 if(draining)return;draining=true;
 try{while(active.size<3&&queued.length){const job=queued.shift()!;if(job.state!=='queued')continue;job.state='active';active.add(job);try{job.start();}catch{release(job);}}}
 finally{draining=false;}
}
/** Ephemeral operation slots only, never an authorization or response cache.
 * A release closes only this job and is idempotent after load/error/unmount.
 */
export function acquireImageRequest(start:()=>void):()=>void{
 const job:Job={start,state:'queued'};queued.push(job);drain();return()=>release(job);
}
