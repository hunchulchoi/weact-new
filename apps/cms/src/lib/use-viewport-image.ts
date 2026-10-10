'use client';
import {useEffect,useRef,useState} from 'react';
/** No server/initial hydration destination. Activation is one-time within200px
 * of the viewport; the caller remounts this hook for a new image proof identity.
 */
export function useViewportImage(){
 const ref=useRef<HTMLDivElement>(null),[visible,setVisible]=useState(false);
 useEffect(()=>{
  const node=ref.current;if(!node)return;
  let live=true,disconnected=false,observer:IntersectionObserver|undefined;
  const disconnect=()=>{if(disconnected)return;disconnected=true;try{observer?.disconnect();}catch{/* Cleanup does not create a new request. */}};
  const activate=()=>{if(!live||!node.isConnected)return;live=false;disconnect();setVisible(true);};
  if(typeof IntersectionObserver!=='function')activate();
  else try{
   observer=new IntersectionObserver(entries=>{if(live&&entries.some(entry=>entry.target===node&&entry.isIntersecting))activate();},{root:null,rootMargin:'200px',threshold:0});
   observer.observe(node);
  }catch{disconnect();activate();}
  return()=>{live=false;disconnect();};
 },[]);
 return {ref,visible};
}
