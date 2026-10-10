'use client';
import {useEffect,useRef,useState} from 'react';
import type {Editor} from '@tiptap/core';
import type {ResolvedPos} from '@tiptap/pm/model';
import {CellSelection,TableMap} from '@tiptap/pm/tables';
import {TextSelection} from '@tiptap/pm/state';
import {activeCmsTable} from '@/lib/editor/cms-table';
import './table-selection-controls.css';

type Owner={id:string;resource:string;source:string;version:string};
type Props={editor:Editor;target:NonNullable<ReturnType<typeof activeCmsTable>>;owner:Owner;scopeToken:unknown;authorityEpoch:number;enabled:boolean;canAct:()=>boolean};
function cellPosition($pos:ResolvedPos):number|null{
 for(let depth=$pos.depth;depth>0;depth--)if(['tableCell','tableHeader'].includes($pos.node(depth).type.name))return $pos.before(depth);
 return null;
}
function context(editor:Editor,target:Props['target']){
 if(editor.isDestroyed)return null;
 const current=activeCmsTable(editor);if(!current||current.pos!==target.pos||current.node!==target.node)return null;
 const {selection,doc}=editor.state,map=TableMap.get(current.node),start=current.pos+1;
 const head=selection instanceof CellSelection?selection.$headCell.pos:cellPosition(selection.$to);
 const anchor=selection instanceof CellSelection?selection.$anchorCell.pos:cellPosition(selection.$from);
 if(head===null||anchor===null||!map.map.includes(head-start)||!map.map.includes(anchor-start))return null;
 let count=1;if(selection instanceof CellSelection){count=0;selection.forEachCell(()=>count++);}
 return {map,start,doc,head,count,cellSelection:selection instanceof CellSelection,rows:current.rows,cols:current.cols};
}
/** Selection-only controls use the current validated canonical table; they never edit its cells. */
export function TableSelectionControls(props:Props){
 const root=useRef<HTMLElement>(null),mounted=useRef(true),latest=useRef(props);latest.current=props;
 const [,refresh]=useState(0);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{const editor=props.editor;let live=true;const sync=()=>{if(live)refresh(value=>value+1);};editor.on('transaction',sync);return()=>{live=false;editor.off('transaction',sync);};},[props.editor]);
 const allowed=()=>{
  const current=latest.current;
  return mounted.current&&root.current?.isConnected&&current.enabled&&current.editor===props.editor
   && current.authorityEpoch===props.authorityEpoch&&Object.is(current.scopeToken,props.scopeToken)
   && current.target.pos===props.target.pos&&current.target.node===props.target.node
   && (['id','resource','source','version'] as const).every(key=>current.owner[key]===props.owner[key])
   && !current.editor.isDestroyed&&current.editor.isEditable&&!current.editor.view.composing
   && !root.current.closest('[inert],[aria-disabled="true"]')&&!current.editor.view.dom.closest('[inert],[aria-disabled="true"]')&&current.canAct();
 };
 const current=props.enabled?context(props.editor,props.target):null;
 const select=(mode:'row'|'column'|'all'|'clear')=>{
  if(!allowed())return;const fresh=context(props.editor,props.target);if(!fresh)return;
  const {doc,start,map,head}=fresh;
  const selection=mode==='row'?CellSelection.rowSelection(doc.resolve(head)):mode==='column'?CellSelection.colSelection(doc.resolve(head)):
   mode==='all'?new CellSelection(doc.resolve(start+map.map[0]!),doc.resolve(start+map.map.at(-1)!)):TextSelection.near(doc.resolve(head+1));
  // No document steps and no new undo event. Keep a selection button focused for repeated keyboard use.
  props.editor.view.dispatch(props.editor.state.tr.setSelection(selection).setMeta('addToHistory',false));
  if(mode==='clear'&&allowed())props.editor.view.focus();
 };
 return <section ref={root} className="be-table-selection" aria-label="표 셀 선택">
  <p role="status" aria-label="표 선택 상태" aria-live="polite" aria-atomic="true">{current?`표 ${current.rows}행 ${current.cols}열 · 선택한 셀 ${current.count}개`:'현재 표의 셀을 선택해 주세요.'}</p>
  <div><button type="button" disabled={!props.enabled||!current} onClick={()=>select('row')}>현재 행 선택</button><button type="button" disabled={!props.enabled||!current} onClick={()=>select('column')}>현재 열 선택</button><button type="button" disabled={!props.enabled||!current} onClick={()=>select('all')}>표 전체 선택</button><button type="button" disabled={!props.enabled||!current?.cellSelection} onClick={()=>select('clear')}>셀 선택 해제</button></div>
 </section>;
}
