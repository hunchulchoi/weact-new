'use client';
import {EditorToolbarIcon} from './EditorToolbarIcon';
import {useEffect,useRef,useState} from 'react';
import type {Editor} from '@tiptap/core';
import {EditorState} from '@tiptap/pm/state';

/** A new state initializes the history plugin too, so keyboard undo shares the same boundary. */
export function resetEditorHistory(editor:Editor){
 if(editor.isDestroyed)return;
 const state=editor.state;
 editor.view.updateState(EditorState.create({schema:state.schema,doc:state.doc,selection:state.selection,storedMarks:state.storedMarks,plugins:state.plugins}));
}
export function EditorHistoryControls({editor,disabled,canAct}:{editor:Editor|null;disabled:boolean;canAct:()=>boolean}){
 const [,refresh]=useState(0),mounted=useRef(true),current=useRef({editor,disabled,canAct});
 current.current={editor,disabled,canAct};
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{if(!editor)return;let live=true;const sync=()=>{if(live)refresh(value=>value+1);};editor.on('transaction',sync);return()=>{live=false;editor.off('transaction',sync);};},[editor]);
 const allowed=!disabled && !!editor && !editor.isDestroyed && editor.isEditable;
 const undo=allowed && editor.can().undo(),redo=allowed && editor.can().redo();
 const run=(action:'undo'|'redo')=>{
  const live=current.current;
  if(!mounted.current || live.disabled || !live.editor || live.editor!==editor || live.editor.isDestroyed || !live.editor.isEditable || !live.canAct() || !live.editor.can()[action]())return;
  live.editor.chain().focus()[action]().run();
 };
 return <span className="be-history-controls be-tool-group" role="group" aria-label="편집 기록"><button type="button" className="be-icon-button" aria-label="실행 취소" title="실행 취소 (⌘/Ctrl+Z)" disabled={!undo} onClick={()=>run('undo')}><EditorToolbarIcon name="undo"/><span className="be-tool-label">실행 취소</span></button><button type="button" className="be-icon-button" aria-label="다시 실행" title="다시 실행 (⌘/Ctrl+Shift+Z)" disabled={!redo} onClick={()=>run('redo')}><EditorToolbarIcon name="redo"/><span className="be-tool-label">다시 실행</span></button></span>;
}
