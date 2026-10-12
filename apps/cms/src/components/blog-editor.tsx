'use client';
import {EditorToolbarIcon} from './EditorToolbarIcon';
import {isLegacyEditorImageUrl} from '@/lib/legacy-editor-image';
import {EditorMetadataFields} from './EditorMetadataFields';
import {LegacyFeaturedPhoto} from './LegacyFeaturedPhoto';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditor, useEditorState, EditorContent } from '@tiptap/react';
import { NodeSelection, TextSelection, type Transaction, type SelectionBookmark } from '@tiptap/pm/state';
import {getMarkRange} from '@tiptap/core';
import {publicRichLinkHref} from '@/lib/public-rich-link';
import type { Node as ProseMirrorNode, Mark } from '@tiptap/pm/model';
import { cmsPhotoAttrsFromAsset, moveCmsPhoto, type CmsPhotoAttrs } from '@/lib/editor/cms-photo';
import { cmsGalleryFromAssets, removeSelectedCmsPhoto } from '@/lib/editor/cms-gallery';
import {TableSelectionControls} from './TableSelectionControls';
import {SelectedGalleryOrder} from './SelectedGalleryOrder';
import {SelectedPhotoAlt} from './SelectedPhotoAlt';
import {replaceSelectedCmsPhoto} from '@/lib/editor/cms-photo-replacement';
import {SelectedPhotoReplacement} from './SelectedPhotoReplacement';
import {SelectedLinkCardUrl} from './SelectedLinkCardUrl';
import { activeCmsTable, cmsTableCan, runCmsTableCommand, type CmsTableCommand } from '@/lib/editor/cms-table';
import { normalizeLinkCard } from '@/lib/link-card';
import {validateLinkCardThumbnail} from '@/lib/link-card-thumbnail';
import type {LinkThumbnailInput} from '@/contracts/link-thumbnail';
import { validateLinkCardMetadata } from '@/lib/link-card-metadata';
import type { CmsLinkCardAttrs } from '@/lib/editor/cms-link-card';
import type { CmsMediaLibraryItem } from '@/contracts/media-library';
import sanitizeHtml from 'sanitize-html';
import type { BlogEditorProps, EditorDocument, EditorSaveInput, StoryCategory } from '@/contracts/cms';
import { buildExtensions } from '@/lib/editor/extensions';
import { CATEGORIES, isStoryResource, statusLabel } from '@/lib/editor/document';
import { editorErrorMessage,EditorRequestError } from '@/lib/editor/request-error';
import {EditorConflictComparison} from './EditorConflictComparison';
import {missingConflictPhotos} from '@/lib/editor-conflict-client';
import { normalizeCmsMediaUrl } from '@/lib/media-url';
import { normalizeEditorMediaUrl } from '@/lib/cms-editor-media-url';
import {ContentPreview} from './ContentPreview';
import {EditorHistoryControls,resetEditorHistory} from './EditorHistoryControls';
import {EditorDiscardChanges} from './EditorDiscardChanges';
import {SelectedLinkCardDescription} from './SelectedLinkCardDescription';
import {SelectedPhotoCaption} from './SelectedPhotoCaption';
import './blog-editor.css';

type BusyKind = 'draft' | 'save' | 'publish' | 'unpublish' | 'preview' | 'upload' | 'conflict' | null;
type MetadataTarget={kind:'form';url:string;title:string;titleSerial:number}|{kind:'card';pos:number;node:ProseMirrorNode;url:string;title:string};
type StoredLinkMetadata=NonNullable<ReturnType<typeof validateLinkCardMetadata>>;
type MetadataDisplay={target:MetadataTarget;state:'loading'|'success'|'failure'|'canceled';message:string;proposedTitle?:string;proposedMetadata?:StoredLinkMetadata};
type ThumbnailDisplay={target:MetadataTarget;state:'loading'|'success'|'failure';message:string;proposed?:CmsPhotoAttrs};
const metadataTimeLabel=(value:string)=>new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false});
const TABLE_CONTROLS:Array<[CmsTableCommand,string]>=[
  ['addRowBefore','행 위에 추가'],['addRowAfter','행 아래에 추가'],['deleteRow','행 삭제'],
  ['addColumnBefore','열 왼쪽에 추가'],['addColumnAfter','열 오른쪽에 추가'],['deleteColumn','열 삭제'],
  ['mergeCells','셀 병합'],['splitCell','셀 분할'],['toggleHeaderRow','머리글 행'],['toggleHeaderColumn','머리글 열'],['toggleHeaderCell','머리글 셀'],['deleteTable','표 삭제'],
];

const LEGACY_TAGS = [
  'p','h1','h2','h3','h4','h5','h6','blockquote','ul','ol','li','a','img','figure','figcaption','caption',
  'table','thead','tbody','tfoot','tr','th','td','strong','em','b','i','u','s','br','hr','div','span','pre','code',
];
const LEGACY_ATTRS = {
  a: ['href'],
  img: ['src', 'alt', 'width', 'height'],
  td: ['colspan', 'rowspan'],
  th: ['colspan', 'rowspan'],
  '*': ['class'], // wp-image-* and layout classes identify existing media
};

/** Read-only bodies are only ever rendered after sanitize-html cleanup. */
export function sanitizeLegacy(html: string,context?:{resource:string;id:string}): string {
  return sanitizeHtml(html, {
    allowedTags: LEGACY_TAGS,
    allowedAttributes: LEGACY_ATTRS,
    allowedSchemes: ['https', 'http'],
    disallowedTagsMode: 'discard',
    transformTags: {
      img: (tagName, attrs) => {
        const src = attrs.src&&isLegacyEditorImageUrl(attrs.src,context)?attrs.src:attrs.src ? (normalizeEditorMediaUrl(attrs.src) ?? normalizeCmsMediaUrl(attrs.src)) : null;
        const { src: _source, ...identity } = attrs;
        return { tagName, attribs: src ? { ...identity, src } : identity };
      },
    },
  });
}

/** Keep an unfinished title/IME draft separate from the valid, saved card title. */
function SelectedLinkCardTitle({title,url,disabled,onEdit,onTouch,onComposition}:{title:string;url:string;disabled:boolean;onEdit:(value:string)=>void;onTouch:()=>void;onComposition:(value:boolean)=>void}){
  const [draft,setDraft]=useState(title),ownTitle=useRef<string|null>(null),composing=useRef(false);
  // Suppress only the acknowledgment of our own edit; later undo/redo must refresh the draft.
  useEffect(()=>{if(ownTitle.current!==title)setDraft(title);ownTitle.current=null;},[title]);
  const commit=(value:string)=>{ownTitle.current=normalizeLinkCard(url,value)?.title??null;onEdit(value);};
  return <label>선택한 카드 제목<input value={draft} maxLength={300} disabled={disabled}
    onChange={event=>{const value=event.target.value;onTouch();setDraft(value);if(!composing.current)commit(value);}}
    onCompositionStart={()=>{composing.current=true;onComposition(true);}}
    onCompositionEnd={event=>{composing.current=false;onComposition(false);commit(event.currentTarget.value);}}
    onBlur={()=>{if(!composing.current && draft!==title)commit(draft);}}/></label>;
}

export function BlogEditor(props: BlogEditorProps) {
  const { initialDocument, onSave, onPreview, onUpload, media } = props;
  const [document, setDocument] = useState(initialDocument);
  const saveOnly=initialDocument.editingScope==='save-only' || document.editingScope==='save-only';
  const lastSource=useRef(initialDocument),lastHistoryScope=useRef(props.previewScopeToken);
  const [title, setTitle] = useState(initialDocument.title);
  const [summary,setSummary]=useState(initialDocument.summary??'');
  const [category,setCategory] = useState<StoryCategory | null>(initialDocument.category);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<BusyKind>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [conflict,setConflict]=useState(false),[conflictBaseline,setConflictBaseline]=useState<EditorDocument|null>(null);
  const conflictMediaRef=useRef(conflictBaseline);conflictMediaRef.current=conflictBaseline;const [,refreshConflictMedia]=useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [composing, setComposingState] = useState(false);
  const composingRef=useRef(false);
  const metadataAbortRef=useRef<()=>void>(()=>{});
  const setComposing=useCallback((value:boolean)=>{composingRef.current=value;if(value)metadataAbortRef.current();setComposingState(value);},[]);
  const fileRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const uploadPickerAuthority=useRef({document,source:initialDocument,callback:props.onRequestMediaUpload,onUpload});
  uploadPickerAuthority.current={document,source:initialDocument,callback:props.onRequestMediaUpload,onUpload};
  const busyRef = useRef(false);
  const operationEpoch=useRef(0),operationSequence=useRef(0),operationMounted=useRef(true);
  const operationKey=JSON.stringify([initialDocument.id,initialDocument.resource,initialDocument.source,initialDocument.operations.view,initialDocument.operations.edit,initialDocument.compatibility.editable,initialDocument.editingScope]);
  const operationBoundary=useRef({key:operationKey,scope:props.previewScopeToken});
  if(operationBoundary.current.key!==operationKey || !Object.is(operationBoundary.current.scope,props.previewScopeToken)){
    operationEpoch.current++;operationBoundary.current={key:operationKey,scope:props.previewScopeToken};
  }
  const activeOperation=useRef<{sequence:number;epoch:number;kind:Exclude<BusyKind,null>}|null>(null);
  const saveAuthority=useRef({source:initialDocument,document,onSave});saveAuthority.current={source:initialDocument,document,onSave};
  useEffect(()=>{operationMounted.current=true;return()=>{operationMounted.current=false;operationEpoch.current++;activeOperation.current=null;};},[]);
  const pasteEditableRef=useRef(false);
  const changeRef = useRef(0);
  const inserted = useRef(new Set<string>());
  const featuredTokens = useRef(new Set<string>());
  const galleryTokens = useRef(new Set<string>());
  const featuredChanged = useRef(false);
  const [featured,setFeatured] = useState<CmsMediaLibraryItem|null>(initialDocument.featuredPhoto??null);
  const [selectedPhoto,setSelectedPhoto] = useState<{pos:number;node:ProseMirrorNode;attrs:CmsPhotoAttrs;index:number;count:number;gallery:boolean}|null>(null);
  const [tableContext,setTableContext] = useState<ReturnType<typeof activeCmsTable>>(null);
  const [selectedLinkCard,setSelectedLinkCard] = useState<{pos:number;node:ProseMirrorNode;attrs:CmsLinkCardAttrs}|null>(null);
  const [tableInsert,setTableInsert]=useState<{bookmark:SelectionBookmark;marks:readonly Mark[]|null;doc:ProseMirrorNode;source:EditorDocument;version:string;epoch:number}|null>(null);
  const tableInsertRef=useRef(tableInsert);tableInsertRef.current=tableInsert;
  const [tableRows,setTableRows]=useState('3'),[tableCols,setTableCols]=useState('3'),[tableHeader,setTableHeader]=useState(true),[tableInsertError,setTableInsertError]=useState('');
  const tableRowsInput=useRef<HTMLInputElement>(null),tableInsertForm=useRef<HTMLFormElement>(null),tableInsertComposing=useRef(false);
  const discardTableInsert=useCallback(()=>{tableInsertRef.current=null;setTableInsert(null);setTableInsertError('');if(tableInsertComposing.current){tableInsertComposing.current=false;setComposing(false);}},[setComposing]);
  useEffect(()=>{if(tableInsert)tableRowsInput.current?.focus();},[tableInsert]);
  const [inlineLink,setInlineLink]=useState<{from:number;to:number;linked:boolean;doc:ProseMirrorNode;source:typeof initialDocument;version:string}|null>(null);
  const inlineLinkRef=useRef(inlineLink);inlineLinkRef.current=inlineLink;
  const [inlineLinkUrl,setInlineLinkUrl]=useState(''),[inlineLinkError,setInlineLinkError]=useState('');
  const inlineLinkInput=useRef<HTMLInputElement>(null),inlineLinkComposing=useRef(false);
  const discardInlineLink=useCallback(()=>{
    inlineLinkRef.current=null;setInlineLink(null);setInlineLinkError('');
    if(inlineLinkComposing.current){inlineLinkComposing.current=false;setComposing(false);}
  },[setComposing]);
  useEffect(()=>{if(inlineLink)inlineLinkInput.current?.focus();},[inlineLink]);
  const [linkCardForm,setLinkCardForm] = useState(false);
  const [linkCardUrl,setLinkCardUrl] = useState('');
  const [linkCardTitle,setLinkCardTitle] = useState('');
  const [linkCardError,setLinkCardError] = useState('');
  const [linkCardMetadata,setLinkCardMetadata]=useState<StoredLinkMetadata|null>(null);
  const [linkCardThumbnail,setLinkCardThumbnail]=useState<CmsPhotoAttrs|null>(null);
  const [thumbnailDisplay,setThumbnailDisplay]=useState<ThumbnailDisplay|null>(null);
  const thumbnailActive=useRef<{sequence:number;controller:AbortController;target:MetadataTarget}|null>(null);
  const thumbnailSequence=useRef(0),thumbnailAbortRef=useRef<()=>void>(()=>{});
  const linkCardUrlRef=useRef<HTMLInputElement>(null);
  const linkCardSubmitted=useRef(false);
  const [metadataDisplay,setMetadataDisplay]=useState<MetadataDisplay|null>(null);
  const metadataStatusRef=useRef<HTMLDivElement>(null);
  const metadataSequence=useRef(0),metadataMounted=useRef(false);
  const metadataActive=useRef<{sequence:number;controller:AbortController;target:MetadataTarget;source:EditorDocument;id:string;resource:string;version:string}|null>(null);
  const metadataPasteRef=useRef<(pos:number)=>void>(()=>{});
  const humanCardTitles=useRef(new WeakSet<ProseMirrorNode>());
  const automaticCardTitles=useRef(new WeakSet<ProseMirrorNode>());
  const formCurrent=useRef({open:linkCardForm,url:linkCardUrl,title:linkCardTitle,titleSerial:0});
  formCurrent.current={...formCurrent.current,open:linkCardForm,url:linkCardUrl,title:linkCardTitle};
  useEffect(()=>{if(linkCardForm)linkCardUrlRef.current?.focus();},[linkCardForm]);

  useEffect(() => { props.onDirtyChange?.(dirty); }, [dirty, props.onDirtyChange]);
  // The old prototype prop is explicit; real documents never regain a revoked grant by omission.
  const lifecycleRequired=useRef(props.allowPublish!==true || initialDocument.lifecycle!==undefined);
  const ops = document.operations;
  const canView = ops.view;
  const canEdit = ops.edit;
  const editable = canView && canEdit && document.compatibility.editable && (!saveOnly || ['draft','publish'].includes(document.status));
  pasteEditableRef.current=editable;
  const metadataAuthority=useRef({document,source:initialDocument,callback:props.onLinkMetadata,thumbnailCallback:props.onLinkThumbnail,editable});
  metadataAuthority.current={document,source:initialDocument,callback:props.onLinkMetadata,thumbnailCallback:props.onLinkThumbnail,editable};
  const canPublish=!saveOnly && editable && document.status==='draft' && (document.lifecycle?document.lifecycle.publish===true:!lifecycleRequired.current && props.allowPublish===true);
  const canUnpublish=!saveOnly && editable && document.status==='publish' && document.lifecycle?.unpublish===true;

  const bump = useCallback(() => { changeRef.current += 1; setDirty(true);if(conflictMediaRef.current)refreshConflictMedia(value=>value+1); }, []);

  const editor = useEditor({
    extensions: buildExtensions({canPasteLinkCard:()=>!busyRef.current && !composingRef.current && pasteEditableRef.current,onPastedLinkCard:pos=>metadataPasteRef.current(pos)}),
    content: editable ? initialDocument.html : '',
    immediatelyRender: false,
    onUpdate: bump,
  });
  // Selection-only transactions and later edits need not change React's dirty flag.
  const formattingState=useEditorState({editor,selector:({editor:current})=>({
    bold:current?.isActive('bold')??false,
    italic:current?.isActive('italic')??false,
    underline:current?.isActive('underline')??false,
    strike:current?.isActive('strike')??false,
    heading:current?.isActive('heading',{level:2})?'h2':current?.isActive('heading',{level:3})?'h3':'p',
    left:current?.isActive({textAlign:'left'})??false,
    center:current?.isActive({textAlign:'center'})??false,
    right:current?.isActive({textAlign:'right'})??false,
    bulletList:current?.isActive('bulletList')??false,
    orderedList:current?.isActive('orderedList')??false,
    code:current?.isActive('code')??false,
    codeBlock:current?.isActive('codeBlock')??false,
  })});

  useEffect(()=>{
    if(!editor || editor.isDestroyed)return;
    // Player DOM is temporary; stop it when the editing authority or interaction changes.
    editor.view.dom.dispatchEvent(new Event('weact-link-player-reset'));
    return ()=>{if(!editor.isDestroyed)editor.view.dom.dispatchEvent(new Event('weact-link-player-reset'));};
  },[editor,initialDocument,document.version,editable,busy,composing]);

  useEffect(()=>{
    const previous=lastSource.current,scopeChanged=!Object.is(lastHistoryScope.current,props.previewScopeToken);
    if(previous===initialDocument && !scopeChanged)return;
    // Acknowledgments for this owner refresh authority without replacing unsaved input/history.
    const ownerChanged=previous.id!==initialDocument.id || previous.resource!==initialDocument.resource || previous.source!==initialDocument.source;
    const authorityChanged=previous.operations.view!==initialDocument.operations.view || previous.operations.edit!==initialDocument.operations.edit || previous.compatibility.editable!==initialDocument.compatibility.editable || previous.editingScope!==initialDocument.editingScope;
    const nowEditable=initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable;
    if(ownerChanged || authorityChanged || scopeChanged){
      if(!editor)return;
      activeOperation.current=null;busyRef.current=false;setBusy(null);
      metadataAbortRef.current();discardInlineLink();discardTableInsert();setComposing(false);
      setLinkCardForm(false);setLinkCardUrl('');setLinkCardTitle('');setLinkCardError('');setLinkCardMetadata(null);setLinkCardThumbnail(null);
      formCurrent.current={open:false,url:'',title:'',titleSerial:0};linkCardSubmitted.current=false;
      setSelectedPhoto(null);setSelectedLinkCard(null);setTableContext(null);
      editor.commands.setContent(nowEditable?initialDocument.html:'',{emitUpdate:false});
      resetEditorHistory(editor);
      setTitle(initialDocument.title);setSummary(initialDocument.summary??'');setCategory(initialDocument.category);setFeatured(initialDocument.featuredPhoto??null);featuredChanged.current=false;
      inserted.current.clear();featuredTokens.current.clear();galleryTokens.current.clear();
      setDirty(false);setError('');setNotice('');setConflict(false);setConflictBaseline(null);changeRef.current++;
    }
    setDocument(initialDocument);lastSource.current=initialDocument;lastHistoryScope.current=props.previewScopeToken;
  },[initialDocument,editor,props.previewScopeToken,discardInlineLink,discardTableInsert,setComposing]);

  useEffect(()=>{
    const current=inlineLinkRef.current;
    if(current && (current.source!==initialDocument || current.version!==document.version || !editable)){
      discardInlineLink();
    }
  },[initialDocument,document.version,editable,discardInlineLink]);
  useEffect(()=>{
    if(!editor)return;
    const invalidate=()=>{const current=inlineLinkRef.current;if(current && editor.state.doc!==current.doc)discardInlineLink();};
    editor.on('transaction',invalidate);return()=>{editor.off('transaction',invalidate);};
  },[editor,discardInlineLink]);
  const canEditInlineLink=()=>!!editor && !editor.isDestroyed && editor.isEditable && editable
    && initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable
    && !busyRef.current && !composingRef.current && !editor.view.composing && !editor.view.dom.closest('[inert]');
  // Controls belong to this authority frame and epoch, not just this Editor instance.
  const formattingFrame=useMemo(()=>({editor,source:initialDocument,version:initialDocument.version,documentVersion:document.version,epoch:operationEpoch.current}),[editor,initialDocument,initialDocument.version,document.version,operationEpoch.current,props.previewScopeToken]);
  const currentFormattingFrame=useRef(formattingFrame);currentFormattingFrame.current=formattingFrame;
  const formattingDisabled=!editor || !editable || composing || busy!==null
    || !initialDocument.operations.view || !initialDocument.operations.edit || !initialDocument.compatibility.editable
    || document.id!==initialDocument.id || document.resource!==initialDocument.resource || document.source!==initialDocument.source
    || lastSource.current.id!==initialDocument.id || lastSource.current.resource!==initialDocument.resource || lastSource.current.source!==initialDocument.source
    || !Object.is(lastHistoryScope.current,props.previewScopeToken);
  const formattingAllowed=(control?:HTMLElement,blockCommand=false)=>currentFormattingFrame.current===formattingFrame
    && operationMounted.current && operationEpoch.current===formattingFrame.epoch
    && initialDocument.version===formattingFrame.version && document.version===formattingFrame.documentVersion
    && canEditInlineLink() && !!editor && editor.view.dom.isConnected
    && !editor.view.dom.closest('[inert],[aria-disabled="true"]')
    && (!control || (control.isConnected && !control.closest('[inert],[aria-disabled="true"]')))
    && document.id===initialDocument.id && document.resource===initialDocument.resource && document.source===initialDocument.source
    && lastSource.current.id===initialDocument.id && lastSource.current.resource===initialDocument.resource && lastSource.current.source===initialDocument.source
    && Object.is(lastHistoryScope.current,props.previewScopeToken)
    && (!blockCommand || !activeCmsTable(editor));
  useEffect(()=>{
    const current=tableInsertRef.current;
    if(current && (current.source!==initialDocument || current.version!==document.version || current.epoch!==operationEpoch.current || !editable))discardTableInsert();
  },[initialDocument,document.version,editable,props.previewScopeToken,discardTableInsert]);
  useEffect(()=>{
    if(!editor)return;
    const invalidate=()=>{const current=tableInsertRef.current;if(current && editor.state.doc!==current.doc)discardTableInsert();};
    editor.on('transaction',invalidate);return()=>{editor.off('transaction',invalidate);};
  },[editor,discardTableInsert]);
  const tableInsertAllowed=()=>canEditInlineLink() && !!editor && !editor.view.dom.closest('[aria-disabled="true"]')
    && document.id===initialDocument.id && document.resource===initialDocument.resource && document.source===initialDocument.source
    && lastSource.current.id===initialDocument.id && lastSource.current.resource===initialDocument.resource && lastSource.current.source===initialDocument.source
    && Object.is(lastHistoryScope.current,props.previewScopeToken);
  const openTableInsert=()=>{
    if(!tableInsertAllowed() || !editor || activeCmsTable(editor))return;
    discardInlineLink();
    const current={bookmark:editor.state.selection.getBookmark(),marks:editor.state.storedMarks,doc:editor.state.doc,source:initialDocument,version:document.version,epoch:operationEpoch.current};
    tableInsertRef.current=current;setTableInsert(current);setTableRows('3');setTableCols('3');setTableHeader(true);setTableInsertError('');
  };
  const closeTableInsert=()=>{
    if(composingRef.current || editor?.view.composing)return;
    const current=tableInsertRef.current;discardTableInsert();
    if(current && tableInsertAllowed() && editor && current.doc===editor.state.doc && current.epoch===operationEpoch.current){
      editor.view.dispatch(editor.state.tr.setSelection(current.bookmark.resolve(editor.state.doc)).setStoredMarks(current.marks));editor.view.focus();
    }
  };
  const insertChosenTable=()=>{
    const current=tableInsertRef.current;
    if(!current || !tableInsertForm.current?.isConnected || tableInsertForm.current.closest('[inert],[aria-disabled="true"]') || !tableInsertAllowed() || !editor || current.doc!==editor.state.doc || current.source!==initialDocument || current.version!==document.version || current.epoch!==operationEpoch.current || activeCmsTable(editor))return;
    const rows=/^[1-9][0-9]*$/.test(tableRows)?Number(tableRows):0,cols=/^[1-9][0-9]*$/.test(tableCols)?Number(tableCols):0;
    if(!Number.isSafeInteger(rows) || rows<1 || rows>50 || !Number.isSafeInteger(cols) || cols<1 || cols>20 || rows*cols>1000){setTableInsertError('행 수는 1~50, 열 수는 1~20의 정수로 입력해 주세요.');return;}
    // Restore the captured selection, not the form input's focus or a later editor selection.
    editor.view.dispatch(editor.state.tr.setSelection(current.bookmark.resolve(editor.state.doc)));
    tableInsertRef.current=null;
    if(editor.commands.insertTable({rows,cols,withHeaderRow:tableHeader})){setTableInsert(null);setTableInsertError('');editor.view.focus();}
    else {tableInsertRef.current=current;setTableInsertError('이 위치에는 표를 넣을 수 없습니다. 본문에서 위치를 다시 선택해 주세요.');}
  };
  const openInlineLink=()=>{
    if(!canEditInlineLink() || !editor || activeCmsTable(editor) || !(editor.state.selection instanceof TextSelection))return;
    const {selection,doc}=editor.state,mark=editor.schema.marks.link;
    if(!mark || selection.$from.parent.type.name==='codeBlock')return;
    let from=selection.from,to=selection.to;
    const range=getMarkRange(selection.$from,mark);
    if(range && selection.to<=range.to){from=range.from;to=range.to;}
    let unsupported=false;doc.nodesBetween(from,to,node=>{if(['table','tableCell','tableHeader','codeBlock'].includes(node.type.name) || (node.isText && node.marks.some(mark=>mark.type.name==='code')))unsupported=true;});
    if(unsupported || editor.isActive('code'))return;
    const href=editor.getAttributes('link').href as unknown;
    const current={from,to,linked:typeof href==='string',doc,source:initialDocument,version:document.version};
    inlineLinkRef.current=current;setInlineLink(current);setInlineLinkUrl(typeof href==='string'?href:'');setInlineLinkError('');
  };
  const closeInlineLink=(restore=true)=>{
    if(composingRef.current || editor?.view.composing)return;
    const current=inlineLinkRef.current;discardInlineLink();
    if(restore && current && canEditInlineLink() && editor && current.doc===editor.state.doc){editor.chain().focus().setTextSelection({from:current.from,to:current.to}).run();editor.view.focus();}
  };
  const applyInlineLink=(remove=false)=>{
    const current=inlineLinkRef.current;
    if(!canEditInlineLink() || !editor || !current || current.source!==initialDocument || current.version!==document.version || current.doc!==editor.state.doc)return;
    const href=remove?null:publicRichLinkHref(inlineLinkUrl.trim());
    if(!remove && !href){setInlineLinkError('링크 주소를 확인해 주세요. 사용할 수 있는 http/https 주소를 입력해 주세요.');return;}
    if(remove){editor.chain().focus().setTextSelection({from:current.from,to:current.to}).unsetLink().run();}
    else if(current.from===current.to && !current.linked){
      const original=editor.state.storedMarks??current.doc.resolve(current.from).marks();
      const tr=editor.state.tr.insertText(href!,current.from,current.to);
      tr.addMark(current.from,current.from+href!.length,editor.schema.marks.link!.create({href,target:null,rel:null,class:null}));
      tr.setSelection(TextSelection.create(tr.doc,current.from+href!.length));tr.setStoredMarks(original.filter(mark=>mark.type.name!=='link'));
      editor.view.dispatch(tr);editor.commands.focus();
    }else editor.chain().focus().setTextSelection({from:current.from,to:current.to}).setLink({href:href!,target:null,rel:null,class:null}).run();
    inlineLinkRef.current=null;setInlineLink(null);setInlineLinkError('');
  };

  useEffect(()=>{
    if (!editor) return;
    const sync=(payload?:{transaction:Transaction})=>{
      const active=metadataActive.current;
      if(active?.target.kind==='card' && payload){
        const mapped=payload.transaction.mapping.mapResult(active.target.pos,1);
        if(mapped.deleted || payload.transaction.doc.nodeAt(mapped.pos)!==active.target.node)metadataAbortRef.current();
        else active.target.pos=mapped.pos;
      }
      const thumbnail=thumbnailActive.current;
      if(thumbnail?.target.kind==='card' && payload){
        const mapped=payload.transaction.mapping.mapResult(thumbnail.target.pos,1);
        if(mapped.deleted || payload.transaction.doc.nodeAt(mapped.pos)!==thumbnail.target.node)thumbnailAbortRef.current();
        else thumbnail.target.pos=mapped.pos;
      }
      if(payload?.transaction.getMeta('weact-table-rejection'))setError('표의 형식이나 셀 내용을 확인해 주세요. 기본 글자 서식만 사용할 수 있습니다.');
      const {selection,doc}=editor.state;
      setTableContext(activeCmsTable(editor));
      if (selection instanceof NodeSelection && selection.node.type.name==='cmsPhoto' && (selection.$from.depth===0 || selection.$from.parent.type.name==='cmsGallery')) {
        setSelectedPhoto({pos:selection.from,node:selection.node,attrs:selection.node.attrs as CmsPhotoAttrs,index:selection.$from.index(),count:selection.$from.parent.childCount,gallery:selection.$from.parent.type.name==='cmsGallery'});
      } else setSelectedPhoto(null);
      setSelectedLinkCard(selection instanceof NodeSelection && selection.node.type.name==='cmsLinkCard' && selection.$from.depth===0?{pos:selection.from,node:selection.node,attrs:selection.node.attrs as CmsLinkCardAttrs}:null);
    };
    editor.on('transaction',sync);sync();
    return ()=>{editor.off('transaction',sync);};
  },[editor]);

  const cancelThumbnail=useCallback(()=>{
    thumbnailSequence.current++;thumbnailActive.current?.controller.abort();thumbnailActive.current=null;
    if(metadataMounted.current)setThumbnailDisplay(null);
  },[]);
  thumbnailAbortRef.current=cancelThumbnail;
  const cancelMetadata=useCallback(()=>{
    thumbnailAbortRef.current();
    metadataSequence.current++;metadataActive.current?.controller.abort();metadataActive.current=null;
    if(metadataMounted.current)setMetadataDisplay(null);
  },[]);
  metadataAbortRef.current=cancelMetadata;
  useEffect(()=>{metadataMounted.current=true;return()=>{metadataMounted.current=false;cancelMetadata();};},[cancelMetadata]);
  useEffect(()=>{cancelMetadata();},[initialDocument,document.id,document.resource,document.version,editable,!!props.onLinkMetadata,!!props.onLinkThumbnail,cancelMetadata]);
  useEffect(()=>{
    if(!editor)return;
    // An outside mutation can make the workspace inert without changing editor props.
    const observer=new MutationObserver(records=>{
      if(records.some(record=>record.target instanceof Element && record.target.contains(editor.view.dom) && record.oldValue===null)){cancelMetadata();editor.view.dom.dispatchEvent(new Event('weact-link-player-reset'));}
    });
    observer.observe(window.document.body,{subtree:true,attributes:true,attributeFilter:['inert'],attributeOldValue:true});
    return()=>observer.disconnect();
  },[editor,cancelMetadata]);

  const canGetMetadata=()=>metadataMounted.current && !!editor && !editor.isDestroyed && editor.isEditable && metadataAuthority.current.editable && !!metadataAuthority.current.callback
    && !busyRef.current && !composingRef.current && !editor.view.composing && !editor.view.dom.closest('[inert]');
  const stopMetadata=()=>{
    const active=metadataActive.current,fresh=metadataAuthority.current;
    if(!active || !editor || !canGetMetadata() || fresh.source!==active.source || fresh.document.id!==active.id || fresh.document.resource!==active.resource || fresh.document.version!==active.version)return;
    const target=active.target;
    if(target.kind==='form' ? !formCurrent.current.open || formCurrent.current.url!==target.url : editor.state.doc.nodeAt(target.pos)!==target.node)return;
    // Explicit cancellation is local to this metadata request. Independent
    // thumbnail work and already stored card/form metadata are preserved.
    metadataSequence.current++;metadataActive.current=null;active.controller.abort();
    setMetadataDisplay({target,state:'canceled',message:'링크 정보 조회를 취소했습니다. 주소와 제목은 그대로 유지됩니다.'});
    metadataStatusRef.current?.focus();
  };
  const getMetadata=async(target:MetadataTarget)=>{
    if(!editor || !canGetMetadata())return;
    const normalized=normalizeLinkCard(target.url,'링크');if(!normalized){setLinkCardError('공개 HTTPS 주소를 확인해 주세요.');return;}
    const same=metadataActive.current?.target;
    if(same && same.kind===target.kind && same.url===target.url && (same.kind==='form' || target.kind==='card' && same.node===target.node))return;
    cancelMetadata();const authority=metadataAuthority.current,controller=new AbortController(),sequence=++metadataSequence.current;
    metadataActive.current={sequence,controller,target,source:authority.source,id:authority.document.id,resource:authority.document.resource,version:authority.document.version};setMetadataDisplay({target,state:'loading',message:'링크 정보를 가져오는 중…'});
    const current=()=>{
      const fresh=metadataAuthority.current,active=metadataActive.current;
      return metadataMounted.current && active?.sequence===sequence && !controller.signal.aborted && canGetMetadata()
        && fresh.source===authority.source && fresh.document.id===authority.document.id && fresh.document.resource===authority.document.resource && fresh.document.version===authority.document.version
        && (target.kind==='form'?formCurrent.current.open && formCurrent.current.url===target.url:editor.state.doc.nodeAt(target.pos)===target.node);
    };
    try{
      const result=await authority.callback!({resource:authority.document.resource,id:authority.document.id,version:authority.document.version,url:normalized.url},controller.signal);
      if(!current())return;
      const fetched=validateLinkCardMetadata(result.description,result.fetchedAt);
      if(!fetched || fetched.fetchedAt===null)throw new Error('Invalid metadata');
      const title=result.title,card=title===null?null:normalizeLinkCard(target.url,title);
      if(title!==null && (!card || card.title!==title || /\p{Bidi_Control}/u.test(title)))throw new Error('Invalid metadata');
      let message='제목 정보가 없습니다. 직접 제목을 입력해 주세요.',proposedTitle:string|undefined,proposedMetadata:StoredLinkMetadata|undefined;
      let displayTarget=target,nextTitle=target.title;
      if(card){
        const placeholder=target.kind==='form'?(target.title==='' || target.title===normalized.url && target.titleSerial===0):target.title===normalized.url && automaticCardTitles.current.has(target.node) && !humanCardTitles.current.has(target.node);
        if(target.kind==='form'){
          if(placeholder && formCurrent.current.titleSerial===target.titleSerial){formCurrent.current.title=card.title;setLinkCardTitle(card.title);message='링크 제목을 가져왔습니다.';}
          else message='입력한 제목을 유지했습니다.';
        }else if(placeholder){
          nextTitle=card.title;message='링크 제목을 가져왔습니다.';
        }else{message='입력한 제목을 유지했습니다.';if(card.title!==target.title)proposedTitle=card.title;}
      }
      if(target.kind==='form')setLinkCardMetadata(fetched);
      else{
        const existing=validateLinkCardMetadata(target.node.attrs.description??null,target.node.attrs.fetchedAt??null);
        if(!existing)throw new Error('Invalid card metadata');
        // Refresh is a proposal for an existing snapshot, never an automatic description replacement.
        const next=existing.fetchedAt===null?fetched:existing;
        if(existing.fetchedAt!==null && (existing.description!==fetched.description || existing.fetchedAt!==fetched.fetchedAt))proposedMetadata=fetched;
        if(nextTitle!==target.title || next.description!==existing.description || next.fetchedAt!==existing.fetchedAt){
          // Complete before dispatch because the intended update replaces the immutable node.
          metadataActive.current=null;
          const transaction=editor.state.tr.setNodeMarkup(target.pos,undefined,{...target.node.attrs,title:nextTitle,...next});
          transaction.setStoredMarks(editor.state.storedMarks);transaction.setMeta('addToHistory',false);
          const updated=transaction.doc.nodeAt(target.pos)!;
          if(humanCardTitles.current.has(target.node))humanCardTitles.current.add(updated);
          editor.view.dispatch(transaction);displayTarget={...target,node:updated,title:nextTitle};
        }
      }
      setMetadataDisplay({target:displayTarget,state:'success',message,proposedTitle,proposedMetadata});
      if(authority.thumbnailCallback)void getThumbnail(displayTarget,fetched,true);
    }catch{
      if(current())setMetadataDisplay({target,state:'failure',message:'링크 정보를 가져오지 못했습니다. 주소와 제목은 그대로 유지됩니다.'});
    }finally{
      if(metadataActive.current?.sequence===sequence)metadataActive.current=null;
      if(metadataMounted.current && metadataSequence.current===sequence && !canGetMetadata())setMetadataDisplay(null);
    }
  };
  metadataPasteRef.current=pos=>{
    const node=editor?.state.doc.nodeAt(pos);
    if(node?.type.name==='cmsLinkCard'){automaticCardTitles.current.add(node);void getMetadata({kind:'card',pos,node,url:node.attrs.url,title:node.attrs.title});}
  };
  const canGetThumbnail=()=>metadataAuthority.current.source.editingScope!=='save-only' && metadataAuthority.current.document.editingScope!=='save-only' && metadataMounted.current && !!editor && !editor.isDestroyed && editor.isEditable && metadataAuthority.current.editable && !!metadataAuthority.current.thumbnailCallback
    && !busyRef.current && !composingRef.current && !editor.view.composing && !editor.view.dom.closest('[inert]');
  const setCardThumbnail=(target:Extract<MetadataTarget,{kind:'card'}>,thumbnail:CmsPhotoAttrs|null,automatic=false)=>{
    if(!editor || editor.state.doc.nodeAt(target.pos)!==target.node)return;
    thumbnailActive.current=null;
    const transaction=editor.state.tr.setNodeMarkup(target.pos,undefined,{...target.node.attrs,thumbnail});
    transaction.setStoredMarks(editor.state.storedMarks);if(automatic)transaction.setMeta('addToHistory',false);
    const updated=transaction.doc.nodeAt(target.pos)!;if(humanCardTitles.current.has(target.node))humanCardTitles.current.add(updated);
    editor.view.dispatch(transaction);
    setMetadataDisplay(display=>display?.target.kind==='card' && display.target.node===target.node?{...display,target:{...display.target,node:updated}}:display);
    return {...target,node:updated};
  };
  const getThumbnail=async(target:MetadataTarget,metadata?:StoredLinkMetadata,automatic=false)=>{
    if(!editor || !canGetThumbnail())return;
    const stored=metadata??(target.kind==='form'?linkCardMetadata:validateLinkCardMetadata(target.node.attrs.description??null,target.node.attrs.fetchedAt??null));
    if(!stored?.fetchedAt)return;
    const same=thumbnailActive.current?.target;if(same && same.kind===target.kind && same.url===target.url && (same.kind==='form' || target.kind==='card' && same.node===target.node))return;
    cancelThumbnail();const authority=metadataAuthority.current,controller=new AbortController(),sequence=++thumbnailSequence.current;
    thumbnailActive.current={sequence,controller,target};setThumbnailDisplay({target,state:'loading',message:'썸네일을 가져오는 중…'});
    const current=()=>{
      const fresh=metadataAuthority.current;
      return thumbnailActive.current?.sequence===sequence && !controller.signal.aborted && canGetThumbnail()
        && fresh.source===authority.source && fresh.document.id===authority.document.id && fresh.document.resource===authority.document.resource && fresh.document.version===authority.document.version
        && (target.kind==='form'?formCurrent.current.open && formCurrent.current.url===target.url:editor.state.doc.nodeAt(target.pos)===target.node);
    };
    try{
      const input:LinkThumbnailInput={resource:authority.document.resource,id:authority.document.id,version:authority.document.version,url:target.url,mutationId:crypto.randomUUID()};
      const upload=await authority.thumbnailCallback!(input,controller.signal);if(!current())return;
      if(upload===null){setThumbnailDisplay({target,state:'success',message:'제공된 썸네일이 없습니다.'});return;}
      if(upload.resource!==input.resource || upload.id!==input.id || upload.mutationId!==input.mutationId || upload.pending!==true || !Number.isSafeInteger(upload.expiresAt) || upload.expiresAt<=Date.now())throw new Error();
      const attrs=cmsPhotoAttrsFromAsset(upload.asset,{resource:input.resource,id:input.id});
      const thumbnail=validateLinkCardThumbnail({...attrs,alt:target.kind==='form'?formCurrent.current.title:target.node.attrs.title,caption:''},{resource:input.resource,id:input.id});if(!thumbnail)throw new Error();
      let displayTarget=target,proposed:CmsPhotoAttrs|undefined;
      if(target.kind==='form')setLinkCardThumbnail(thumbnail);
      else if(target.node.attrs.thumbnail){proposed=thumbnail;}
      else displayTarget=setCardThumbnail(target,thumbnail,automatic)!;
      setThumbnailDisplay({target:displayTarget,state:'success',message:proposed?'기존 썸네일을 유지했습니다.':'썸네일을 가져왔습니다.',proposed});
    }catch{if(current())setThumbnailDisplay({target,state:'failure',message:'썸네일을 가져오지 못했습니다. 텍스트 카드는 유지됩니다.'});}
    finally{if(thumbnailActive.current?.sequence===sequence)thumbnailActive.current=null;}
  };
  const getSelectedThumbnail=()=>{
    if(!editor || !selectedLinkCard)return;const node=editor.state.doc.nodeAt(selectedLinkCard.pos);
    if(node?.type.name==='cmsLinkCard')void getThumbnail({kind:'card',pos:selectedLinkCard.pos,node,url:node.attrs.url,title:node.attrs.title});
  };
  const changeThumbnail=(remove=false)=>{
    if(metadataAuthority.current.source.editingScope==='save-only' || metadataAuthority.current.document.editingScope==='save-only' || saveOnly || !editor || !selectedLinkCard || !editable || busyRef.current || composingRef.current || editor.view.composing || editor.view.dom.closest('[inert]'))return;
    const node=editor.state.doc.nodeAt(selectedLinkCard.pos);if(node?.type.name!=='cmsLinkCard')return;
    const display=thumbnailDisplay;
    if(!remove && (display?.state!=='success' || display.target.kind!=='card' || display.target.node!==node || !display.proposed))return;
    const thumbnail=remove?null:validateLinkCardThumbnail(display!.proposed,{resource:document.resource,id:document.id});if(!remove && !thumbnail)return;
    cancelThumbnail();setCardThumbnail({kind:'card',pos:selectedLinkCard.pos,node,url:node.attrs.url,title:node.attrs.title},thumbnail);
  };
  const getFormMetadata=()=>void getMetadata({kind:'form',url:formCurrent.current.url,title:formCurrent.current.title,titleSerial:formCurrent.current.titleSerial});
  const getSelectedMetadata=()=>{
    if(!editor || !selectedLinkCard)return;
    const node=editor.state.doc.nodeAt(selectedLinkCard.pos);
    if(node?.type.name==='cmsLinkCard')void getMetadata({kind:'card',pos:selectedLinkCard.pos,node,url:node.attrs.url,title:node.attrs.title});
  };
  const updateLinkCardTitle=(value:string)=>{
    if(!editor || !selectedLinkCard || !editable || busyRef.current || composingRef.current || editor.view.composing || editor.view.dom.closest('[inert]'))return;
    const card=normalizeLinkCard(selectedLinkCard.attrs.url,value);
    if(!card){setLinkCardError('카드 제목은 300자 이하의 일반 텍스트로 입력해 주세요.');return;}
    const node=editor.state.doc.nodeAt(selectedLinkCard.pos);
    if(node?.type.name!=='cmsLinkCard' || node.attrs.url!==selectedLinkCard.attrs.url)return;
    cancelMetadata();setLinkCardError('');humanCardTitles.current.add(node);
    if(node.attrs.title!==card.title){
      const transaction=editor.state.tr.setNodeMarkup(selectedLinkCard.pos,undefined,{...node.attrs,title:card.title});
      const updated=transaction.doc.nodeAt(selectedLinkCard.pos);if(updated)humanCardTitles.current.add(updated);
      editor.view.dispatch(transaction);
    }
  };
  const applyLinkCardProposal=(kind:'title'|'metadata')=>{
    if(!editor || !selectedLinkCard || !editable || busyRef.current || composingRef.current || editor.view.composing || editor.view.dom.closest('[inert]'))return;
    const display=metadataDisplay;
    if(display?.state!=='success' || display.target.kind!=='card' || editor.state.doc.nodeAt(selectedLinkCard.pos)!==display.target.node)return;
    const target=display.target;
    let attrs={...target.node.attrs};
    if(kind==='title'){
      const card=display.proposedTitle && normalizeLinkCard(attrs.url,display.proposedTitle);
      if(!card || card.title!==display.proposedTitle)return;
      attrs={...attrs,title:card.title};
    }else{
      const metadata=display.proposedMetadata && validateLinkCardMetadata(display.proposedMetadata.description,display.proposedMetadata.fetchedAt);
      if(!metadata || metadata.fetchedAt===null)return;
      attrs={...attrs,...metadata};
    }
    const transaction=editor.state.tr.setNodeMarkup(selectedLinkCard.pos,undefined,attrs);
    transaction.setStoredMarks(editor.state.storedMarks);
    const updated=transaction.doc.nodeAt(selectedLinkCard.pos);if(!updated)return;
    if(kind==='title' || humanCardTitles.current.has(target.node))humanCardTitles.current.add(updated);
    cancelMetadata();editor.view.dispatch(transaction);
    setMetadataDisplay({...display,target:{...target,pos:selectedLinkCard.pos,node:updated,title:attrs.title},
      proposedTitle:kind==='title'?undefined:display.proposedTitle,
      proposedMetadata:kind==='metadata'?undefined:display.proposedMetadata,
      message:kind==='title'?'가져온 제목을 적용했습니다.':'가져온 설명을 적용했습니다.'});
  };

  useEffect(()=>{
    const request=props.photoToInsert;
    if (saveOnly || !editor || !editable || composing || busy!==null || !request || inserted.current.has(request.token)) return;
    if (request.version && request.version!==document.version) {setError('글이 저장되어 이 임시 사진은 본문에 넣을 수 없습니다. 사진을 다시 선택해 주세요.');return;}
    try {
      const attrs=cmsPhotoAttrsFromAsset(request.asset,{resource:document.resource,id:document.id});
      const {selection}=editor.state;
      const pos=selection instanceof NodeSelection && selection.node.type.name==='cmsPhoto'?selection.to:selection.$from.depth>0?selection.$from.after(1):selection.from;
      if (!editor.commands.insertContentAt(pos,{type:'cmsPhoto',attrs})) throw new Error();
      // Keep photos at the document root even when the cursor is inside a list or table.
      let selected:number|null=null;
      editor.state.doc.descendants((node,at)=>{
        if (node.type.name==='cmsPhoto' && node.attrs.attachment===attrs.attachment && node.attrs.uuid===attrs.uuid && (selected===null || Math.abs(at-pos)<Math.abs(selected-pos))) selected=at;
      });
      if (selected===null) throw new Error();
      editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc,selected)));
      inserted.current.add(request.token);setError('');props.onPhotoInserted?.(request.token);
    } catch {setError('사진을 본문에 넣을 수 없습니다. 사진과 글을 다시 확인해 주세요.');}
  },[editor,editable,composing,busy,props.photoToInsert,props.onPhotoInserted,document.resource,document.id,document.version,saveOnly]);

  useEffect(()=>{
    const request=props.galleryToInsert;
    if(saveOnly || !editor || !editable || composing || busy!==null || !request || galleryTokens.current.has(request.token))return;
    if(request.version && request.version!==document.version){setError('글이 저장되어 이 임시 사진은 본문에 넣을 수 없습니다. 사진을 다시 선택해 주세요.');return;}
    try {
      const gallery=cmsGalleryFromAssets(request.assets,{resource:document.resource,id:document.id});
      const {selection}=editor.state;
      const pos=selection.$from.depth>0?selection.$from.after(1):selection.to;
      if(!editor.commands.insertContentAt(pos,gallery))throw new Error();
      const node=editor.state.doc.nodeAt(pos);
      if(node?.type.name!=='cmsGallery')throw new Error();
      editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc,pos+1)));
      galleryTokens.current.add(request.token);setError('');props.onGalleryInserted?.(request.token);
    }catch{setError('갤러리를 본문에 넣을 수 없습니다. 다른 사진 2~20장을 선택해 주세요.');}
  },[editor,editable,composing,busy,props.galleryToInsert,props.onGalleryInserted,document.resource,document.id,document.version,saveOnly]);

  useEffect(()=>{
    const request=props.featuredToSelect;
    if(saveOnly || !editable || composing || busy!==null || !request || featuredTokens.current.has(request.token))return;
    if(request.version && request.version!==document.version){setError('글이 저장되어 이 임시 사진을 대표 사진으로 선택할 수 없습니다. 사진을 다시 선택해 주세요.');return;}
    try {
      if(request.asset!==null)cmsPhotoAttrsFromAsset(request.asset,{resource:document.resource,id:document.id});
      setFeatured(request.asset);featuredChanged.current=true;bump();featuredTokens.current.add(request.token);setError('');props.onFeaturedSelected?.(request.token);
    }catch{setError('대표 사진을 선택할 수 없습니다. 사진과 글을 다시 확인해 주세요.');}
  },[editable,composing,busy,props.featuredToSelect,props.onFeaturedSelected,document.resource,document.id,document.version,bump,saveOnly]);

  const insertLinkCard=()=>{
    if(!editor || !editable || composing || busyRef.current || editor.view.composing || tableContext || linkCardSubmitted.current)return;
    const card=normalizeLinkCard(linkCardUrl,linkCardTitle);
    if(!card){setLinkCardError('주소와 제목을 확인해 주세요. 공개 HTTPS 주소와 300자 이하의 일반 제목을 입력할 수 있습니다.');return;}
    if(linkCardThumbnail && (!linkCardMetadata?.fetchedAt || !validateLinkCardThumbnail(linkCardThumbnail,{resource:document.resource,id:document.id}))){setLinkCardError('썸네일의 소유 문서를 확인해 주세요.');return;}
    cancelMetadata();const {selection}=editor.state;
    const pos=selection.$from.depth>0?selection.$from.after(1):selection.to;
    if(!editor.commands.insertContentAt(pos,{type:'cmsLinkCard',attrs:{url:card.url,title:card.title,...(linkCardMetadata??{}),thumbnail:linkCardThumbnail}})){setLinkCardError('카드를 본문에 넣을 수 없습니다.');return;}
    if(editor.state.doc.nodeAt(pos)?.type.name!=='cmsLinkCard'){setLinkCardError('카드를 본문에 넣을 수 없습니다.');return;}
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc,pos)));
    if(formCurrent.current.titleSerial>0){const insertedCard=editor.state.doc.nodeAt(pos);if(insertedCard)humanCardTitles.current.add(insertedCard);}
    linkCardSubmitted.current=true;formCurrent.current.titleSerial=0;
    setLinkCardForm(false);setLinkCardUrl('');setLinkCardTitle('');setLinkCardMetadata(null);setLinkCardThumbnail(null);setLinkCardError('');
  };
  const changeLinkCard=(convert:boolean)=>{
    if(!editor || !editable || !selectedLinkCard || composing || busyRef.current || editor.view.composing)return;
    const {pos,attrs}=selectedLinkCard;
    const node=editor.state.doc.nodeAt(pos),card=normalizeLinkCard(attrs.url,attrs.title);
    if(node?.type.name!=='cmsLinkCard' || !card)return;
    cancelMetadata();const transaction=editor.state.tr;
    if(convert){
      const link=editor.schema.marks.link;
      if(!link)return;
      const paragraph=editor.schema.nodes.paragraph!.create(null,editor.schema.text(card.title,[link.create({href:card.url,target:null,rel:null,class:null})]));
      transaction.replaceWith(pos,pos+node.nodeSize,paragraph);
    }else transaction.delete(pos,pos+node.nodeSize);
    editor.view.dispatch(transaction);editor.commands.focus();
  };

  // Track IME composition without touching the editor's own input handling.
  useEffect(() => {
    const dom = editor?.view.dom;
    if (!dom) return;
    const start = () => setComposing(true);
    const end = () => setComposing(false);
    dom.addEventListener('compositionstart', start);
    dom.addEventListener('compositionend', end);
    return () => { dom.removeEventListener('compositionstart', start); dom.removeEventListener('compositionend', end); };
  }, [editor]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const input = useCallback(
    (intent: EditorSaveInput['intent']): EditorSaveInput & { changeCount: number } => ({
      id: document.id,
      resource: document.resource,
      version: document.version,
      title: title.trim(),
      html: editor ? editor.getHTML() : initialDocument.html,
      category,
      ...(saveOnly&&document.id.startsWith('legacy:')?{summary}:{}),
      intent,
      ...(!saveOnly&&featuredChanged.current?{featuredMedia:featured?.image??null}:{}),
      changeCount: changeRef.current,
    }),
    [document, title, summary,category, editor, initialDocument.html,featured,saveOnly],
  );

  const guard = useCallback(
    async <T,>(kind: Exclude<BusyKind, null>, run: (isCurrent:()=>boolean) => Promise<T>): Promise<T | undefined> => {
      if (busyRef.current || !operationMounted.current) return undefined;
      const token={sequence:++operationSequence.current,epoch:operationEpoch.current,kind};
      activeOperation.current=token;
      const isCurrent=()=>operationMounted.current && activeOperation.current===token && operationEpoch.current===token.epoch && busyRef.current;
      metadataAbortRef.current();busyRef.current = true;setBusy(kind);setError('');setNotice('');
      try { return await run(isCurrent); }
      catch (cause) {
        // Failures from an obsolete owner never become errors on the current document.
        if(isCurrent()){setError(editorErrorMessage(cause));if(cause instanceof EditorRequestError&&cause.code==='CONFLICT')setConflict(true);}
        return undefined;
      } finally {
        // An old completion must never unlock another owner's newer request.
        if(activeOperation.current===token){activeOperation.current=null;busyRef.current=false;if(operationMounted.current)setBusy(null);}
      }
    },
    [],
  );

  const save = useCallback(
    (intent: 'draft' | 'save' | 'publish' | 'unpublish') => {
      if ((saveAuthority.current.source.editingScope==='save-only' || saveAuthority.current.document.editingScope==='save-only')&&intent!=='save' || !editable || !onSave || composingRef.current || editor?.view.composing || editor?.view.dom.closest('[inert]') || busyRef.current || !initialDocument.operations.view || !initialDocument.operations.edit || !initialDocument.compatibility.editable || initialDocument.id!==document.id || initialDocument.resource!==document.resource || initialDocument.source!==document.source) return;
      if(intent==='publish' && (!canPublish || !window.confirm('이 글의 제목, 본문, 사진을 위액트 홈페이지에 공개할까요? 저장하지 않은 변경도 함께 저장됩니다.')))return;
      if(intent==='unpublish' && (!canUnpublish || !window.confirm('이 글을 초안으로 전환하여 위액트 홈페이지에서 내릴까요? 저장하지 않은 변경도 함께 저장됩니다.')))return;
      return guard(intent, async isCurrent => {
        if (!onSave) return;
        const pending = input(intent),sourceVersion=saveAuthority.current.source.version,sourceKind=saveAuthority.current.document.source;
        if ([...pending.title].length>300) {setError('제목은 최대 300자까지 입력할 수 있습니다.');return;}
        if(conflictBaseline&&missingConflictPhotos(pending,conflictBaseline,props.currentMediaReceipts)>0){setError('이전 사진의 현재 연결을 확인할 수 없습니다. 사진을 제거하거나 다시 선택한 뒤 저장해 주세요.');return;}
        const saved = await onSave(pending),current=saveAuthority.current;
        if(!isCurrent() || !current.onSave || !current.source.operations.view || !current.source.operations.edit || !current.source.compatibility.editable || !current.document.operations.view || !current.document.operations.edit || !current.document.compatibility.editable || editor?.view.dom.closest('[inert]'))return;
        if(current.source.id!==pending.id || current.source.resource!==pending.resource || current.source.source!==sourceKind || current.document.id!==pending.id || current.document.resource!==pending.resource || current.document.source!==sourceKind)return;
        if(saved.id!==pending.id || saved.resource!==pending.resource || saved.source!==sourceKind || saveOnly&&(saved.editingScope!=='save-only' || saved.status!==document.status))throw new Error('Invalid save response identity');
        if((current.source.version!==sourceVersion && current.source.version!==saved.version) || (current.document.version!==pending.version && current.document.version!==saved.version))return;
        setDocument(saved);setConflict(false);setConflictBaseline(null);
        setCategoryIfAllowed(saved.category);
        // Only clear the dirty flag when nothing was typed after the save snapshot.
        if (changeRef.current === pending.changeCount) {setDirty(false);featuredChanged.current=false;}
        setNotice(intent === 'publish' ? '게시했습니다.' : intent === 'unpublish' ? '초안으로 전환했습니다.' : intent === 'draft' ? '임시 저장했습니다.' : '저장했습니다.');
      });
    },
    [guard,onSave,input,conflictBaseline,props.currentMediaReceipts,editable,canPublish,canUnpublish,editor,initialDocument,document.id,document.resource,document.source,saveOnly],
  );

  // Category cannot leave the source's permitted set; the contract carries the
  // current value only, so changes are blocked until an allow-list exists.
  const setCategoryIfAllowed = useCallback((_next: StoryCategory | null) => {}, []);

  const preview = useCallback(
    () =>
      guard('preview', async isCurrent => {
        if (!onPreview) return;
        const url = await onPreview(input('save'));
        if(!isCurrent())return;
        // The preview contract returns a URL; only same-origin pages may embed.
        const parsed = new URL(url, window.location.origin);
        if (parsed.origin !== window.location.origin || !/^https?:$/.test(parsed.protocol)) {
          setError('미리보기 주소를 확인할 수 없습니다.');
          return;
        }
        setPreviewUrl(parsed.href);
      }),
    [guard, onPreview, input],
  );

  const discardSourceProof=JSON.stringify(initialDocument);
  const discardAllowed=useCallback(()=>{
    const current=saveAuthority.current;
    return JSON.stringify(current.source)===discardSourceProof&&!!editor&&!editor.isDestroyed&&editor.isEditable&&operationMounted.current&&!busyRef.current&&!composingRef.current&&!editor.view.composing&&!editor.view.dom.closest('[inert], [aria-disabled="true"]')&&!conflict&&!conflictBaseline&&current.source.operations.view&&current.source.operations.edit&&current.source.compatibility.editable&&current.document===document&&current.document.operations.view&&current.document.operations.edit&&current.document.compatibility.editable&&current.source.id===document.id&&current.source.resource===document.resource&&current.source.source===document.source;
  },[editor,document,conflict,conflictBaseline,discardSourceProof]);
  const discardRevision=useCallback(()=>changeRef.current,[]);
  const discardChanges=useCallback((owner:EditorDocument)=>{
    if(owner!==document||!discardAllowed()||!editor)return false;
    if(!editor.commands.setContent(document.html,{emitUpdate:false,errorOnInvalidContent:true}))return false;
    resetEditorHistory(editor);metadataAbortRef.current();discardInlineLink();discardTableInsert();
    setLinkCardForm(false);setLinkCardUrl('');setLinkCardTitle('');setLinkCardError('');setLinkCardMetadata(null);setLinkCardThumbnail(null);
    formCurrent.current={open:false,url:'',title:'',titleSerial:0};linkCardSubmitted.current=false;
    setSelectedPhoto(null);setSelectedLinkCard(null);setTableContext(null);
    setTitle(document.title);setSummary(document.summary??'');setCategory(document.category);setFeatured(document.featuredPhoto??null);featuredChanged.current=false;
    inserted.current.clear();featuredTokens.current.clear();galleryTokens.current.clear();changeRef.current++;
    setDirty(false);setError('');setNotice('저장하지 않은 변경을 취소했습니다. 현재 저장본으로 돌아왔습니다.');
    queueMicrotask(()=>{if(discardAllowed()&&saveAuthority.current.document===owner)editor.view.focus();});
    return true;
  },[document,discardAllowed,editor,discardInlineLink,discardTableInsert]);

  function requestUploadPicker(mode:'photo'|'gallery') {
    const current=uploadPickerAuthority.current,owner=current.document,source=current.source;
    if(owner.editingScope==='save-only' || source.editingScope==='save-only' || !editor || editor.isDestroyed || !editor.isEditable || busyRef.current || composingRef.current || editor.view.composing || editor.view.dom.closest('[inert]') || editor.isActive('table') || !owner.operations.view || !owner.operations.edit || !owner.compatibility.editable || !source.operations.view || !source.operations.edit || !source.compatibility.editable || owner.id!==source.id || owner.resource!==source.resource || owner.source!==source.source)return;
    if(current.callback){if(owner.version!==source.version)return;current.callback({resource:owner.resource,id:owner.id,version:owner.version,mode});return;}
    if(current.onUpload)(mode==='photo'?fileRef:galleryRef).current?.click();
  }
  const upload = useCallback(
    (files: FileList | null) => {
      if (uploadPickerAuthority.current.source.editingScope==='save-only' || uploadPickerAuthority.current.document.editingScope==='save-only' || !files?.length || !onUpload || !editor) return;
      void guard('upload', async isCurrent => {
        const assets = await onUpload([...files]);
        if(!isCurrent())return;
        const prepared = assets.map(asset => {
          const src = normalizeCmsMediaUrl(asset.url);
          if (!src) throw new Error('사진 주소를 확인해 주세요.');
          return { ...asset, url: src };
        });
        for (const asset of prepared) {
          editor.chain().focus().setImage({ src: asset.url, alt: asset.alt }).run();
        }
      });
    },
    [guard, onUpload, editor],
  );

  if (!canView) {
    return (
      <section className="blog-editor blog-editor--readonly" aria-label="열람 불가">
        <div className="be-warn" role="alert">
          <strong>이 글을 볼 권한이 없습니다.</strong>
          <p>목록으로 돌아가 다른 글을 선택해 주세요.</p>
        </div>
      </section>
    );
  }

  const readOnlyBody = (
    <>
      {document.compatibility.warnings.length > 0 && (
        <div className="be-warn" role="alert">
          <strong>{canEdit ? '이 글은 편집기로 열 수 없는 형식입니다.' : '읽기 전용입니다.'}</strong>
          <ul>
            {document.compatibility.warnings.map((warning, i) => (
              <li key={i}>{warning}</li>
            ))}
          </ul>
        </div>
      )}
      <article className="be-legacy" dangerouslySetInnerHTML={{ __html: sanitizeLegacy(document.html,{resource:document.resource,id:document.id}) }} />
    </>
  );

  const contentPreview = props.onContentPreview ? <ContentPreview owner={document} scopeToken={props.previewScopeToken??initialDocument} snapshot={()=>{const snapshot=input('save');return {id:snapshot.id,resource:snapshot.resource,version:snapshot.version,title:editable?snapshot.title:document.title.trim(),html:editable?snapshot.html:document.html};}} onRequest={props.onContentPreview} onAuthorityDenied={props.onPreviewAuthorityDenied} disabled={composing || busy!==null || !initialDocument.operations.view} canRequest={()=>!busyRef.current && !composingRef.current && !editor?.view.composing && !editor?.view.dom.closest('[inert]')} onBusyChange={active=>{busyRef.current=active;setBusy(active?'preview':null);if(active)metadataAbortRef.current();}}/> : null;

  if (!editable) {
    return (
      <section className="blog-editor blog-editor--readonly" aria-label="읽기 전용 원문">
        <div className="be-readonly-head">
          <h2>{document.title}</h2>
          <span className="be-status">{statusLabel(document)}</span>
        </div>
        <EditorMetadataFields document={document} title={document.title} summary={document.summary??''} category={document.category}/>
        {readOnlyBody}
        {contentPreview && <div className="be-footer">{contentPreview}</div>}
      </section>
    );
  }



  let unresolvedPhotos=0;try{if(conflictBaseline)unresolvedPhotos=missingConflictPhotos(input('save'),conflictBaseline,props.currentMediaReceipts);}catch{unresolvedPhotos=1;}
  const saveDisabled = busy !== null || composing || !onSave || unresolvedPhotos>0;
  const draftable = !saveOnly && document.status === 'draft';
  let featuredSrc:string|null=null;
  if(featured){
    try {
      cmsPhotoAttrsFromAsset(featured,{resource:document.resource,id:document.id});
      const thumb=featured.thumbnail;
      featuredSrc=normalizeEditorMediaUrl('/api/cms/media?'+new URLSearchParams({resource:thumb.resource,id:thumb.id,attachment:String(featured.id),uuid:thumb.uuid,version:String(thumb.version),sha:thumb.sha,variant:'card_320'}));
    }catch{/* Fail closed if a source ever returns a foreign or malformed identity. */}
  }

  return (
    <section className="blog-editor" aria-label="블로그 편집기">
      <EditorMetadataFields document={document} title={title} summary={summary} category={category} dirty={dirty} disabled={busy!==null} onTitleChange={value=>{setTitle(value);bump();}} onSummaryChange={saveOnly&&document.id.startsWith('legacy:')?value=>{setSummary(value);bump();}:undefined} onCompositionStart={()=>setComposing(true)} onCompositionEnd={()=>setComposing(false)}/>


      <div className="be-sticky">
      <div className="be-toolbar be-toolbar--actions" role="toolbar" aria-label="서식 도구">
        <EditorHistoryControls editor={editor} disabled={composing || busy!==null || lastSource.current.id!==initialDocument.id || lastSource.current.resource!==initialDocument.resource || lastSource.current.source!==initialDocument.source || document.id!==initialDocument.id || document.resource!==initialDocument.resource || document.source!==initialDocument.source || !initialDocument.operations.view || !initialDocument.operations.edit || !initialDocument.compatibility.editable || !Object.is(lastHistoryScope.current,props.previewScopeToken)} canAct={()=>canEditInlineLink() && lastSource.current.id===initialDocument.id && lastSource.current.resource===initialDocument.resource && lastSource.current.source===initialDocument.source && document.id===initialDocument.id && document.resource===initialDocument.resource && document.source===initialDocument.source && Object.is(lastHistoryScope.current,props.previewScopeToken)}/>

        <div className="be-tool-group" role="group" aria-label="글자 서식">
        <select
          aria-label="글자 크기"
          disabled={formattingDisabled || !!tableContext}
          value={formattingState?.heading??'p'}
          onChange={(e) => {
            if(!formattingAllowed(e.currentTarget,true))return;
            const v = e.target.value;
            if (v === 'p') editor?.chain().focus().setParagraph().run();
            else if(v==='h2' || v==='h3')editor?.chain().focus().setHeading({ level: v==='h2'?2:3 }).run();
          }}
        >
          <option value="p">본문</option>
          <option value="h2">큰 제목</option>
          <option value="h3">중간 제목</option>
        </select>

        <button type="button" className="be-icon-button" aria-label="굵게" title="굵게" disabled={formattingDisabled} aria-pressed={formattingState?.bold??false} onClick={event => {if(formattingAllowed(event.currentTarget))editor?.chain().focus().toggleBold().run();}}><EditorToolbarIcon name="bold"/><span className="be-tool-label">굵게</span></button>
        <button type="button" className="be-icon-button" aria-label="기울임" title="기울임" disabled={formattingDisabled} aria-pressed={formattingState?.italic??false} onClick={event => {if(formattingAllowed(event.currentTarget))editor?.chain().focus().toggleItalic().run();}}><EditorToolbarIcon name="italic"/><span className="be-tool-label">기울임</span></button>
        <button type="button" className="be-icon-button" aria-label="밑줄" title="밑줄" disabled={formattingDisabled} aria-pressed={formattingState?.underline??false} onClick={event => {if(formattingAllowed(event.currentTarget))editor?.chain().focus().toggleUnderline().run();}}><EditorToolbarIcon name="underline"/><span className="be-tool-label">밑줄</span></button>
        <button type="button" className="be-icon-button" aria-label="취소선" title="취소선" disabled={formattingDisabled} aria-pressed={formattingState?.strike??false} onClick={event => {if(formattingAllowed(event.currentTarget))editor?.chain().focus().toggleStrike().run();}}><EditorToolbarIcon name="strike"/><span className="be-tool-label">취소선</span></button>

        </div>
        <div className="be-tool-group" role="group" aria-label="정렬">
        <button type="button" className="be-icon-button" aria-label="왼쪽" title="왼쪽" disabled={formattingDisabled || !!tableContext} aria-pressed={formattingState?.left??false} onClick={event => {if(formattingAllowed(event.currentTarget,true))editor?.chain().focus().setTextAlign('left').run();}}><EditorToolbarIcon name="left"/><span className="be-tool-label">왼쪽</span></button>
        <button type="button" className="be-icon-button" aria-label="가운데" title="가운데" disabled={formattingDisabled || !!tableContext} aria-pressed={formattingState?.center??false} onClick={event => {if(formattingAllowed(event.currentTarget,true))editor?.chain().focus().setTextAlign('center').run();}}><EditorToolbarIcon name="center"/><span className="be-tool-label">가운데</span></button>
        <button type="button" className="be-icon-button" aria-label="오른쪽" title="오른쪽" disabled={formattingDisabled || !!tableContext} aria-pressed={formattingState?.right??false} onClick={event => {if(formattingAllowed(event.currentTarget,true))editor?.chain().focus().setTextAlign('right').run();}}><EditorToolbarIcon name="right"/><span className="be-tool-label">오른쪽</span></button>
        </div>
        <div className="be-tool-group" role="group" aria-label="목록">
        <button type="button" className="be-icon-button" aria-label="· 목록" title="· 목록" disabled={formattingDisabled || !!tableContext} aria-pressed={formattingState?.bulletList??false} onClick={event => {if(formattingAllowed(event.currentTarget,true))editor?.chain().focus().toggleBulletList().run();}}><EditorToolbarIcon name="bullet"/><span className="be-tool-label">· 목록</span></button>
        <button type="button" className="be-icon-button" aria-label="1. 목록" title="1. 목록" disabled={formattingDisabled || !!tableContext} aria-pressed={formattingState?.orderedList??false} onClick={event => {if(formattingAllowed(event.currentTarget,true))editor?.chain().focus().toggleOrderedList().run();}}><EditorToolbarIcon name="ordered"/><span className="be-tool-label">1. 목록</span></button>
        </div>
        <div className="be-tool-group" role="group" aria-label="삽입">
        <button type="button" disabled={saveOnly || !editor || !editable || busy!==null || composing || (!onUpload && !props.onRequestMediaUpload) || !!tableContext} title={onUpload || props.onRequestMediaUpload ? undefined : '사진 연결은 아직 준비되지 않았습니다'} onClick={()=>requestUploadPicker('photo')}><EditorToolbarIcon name="photo"/><span>사진</span></button>
        <button type="button" disabled={saveOnly || !editor || !editable || busy!==null || composing || (!onUpload && !props.onRequestMediaUpload) || !!tableContext} title={onUpload || props.onRequestMediaUpload ? undefined : '갤러리 연결은 아직 준비되지 않았습니다'} onClick={()=>requestUploadPicker('gallery')}><EditorToolbarIcon name="gallery"/><span>갤러리</span></button>
        <button type="button" disabled={!editor || !!tableContext || composing || busy!==null} aria-expanded={!!tableInsert} onClick={openTableInsert}><EditorToolbarIcon name="table"/><span>표</span></button>
        <button type="button" disabled={!editor || !editor.schema.marks.link || !!tableContext || composing || busy!==null || formattingState?.code || formattingState?.codeBlock} onClick={openInlineLink}><EditorToolbarIcon name="link"/><span>링크</span></button>
        <button type="button" disabled={!editor || !!tableContext || composing || busy!==null} onClick={()=>{if(!editor || composing || busyRef.current || editor.view.composing)return;cancelMetadata();linkCardSubmitted.current=false;setLinkCardForm(true);setLinkCardError('');}}><EditorToolbarIcon name="card"/><span>링크 카드</span></button>
      </div>
      </div>
      {tableContext && <div className="be-table-tools" role="group" aria-label="표 편집">
        <span>{tableContext.rows}행 · {tableContext.cols}열</span>
        {TABLE_CONTROLS.map(([command,label])=><button key={command} type="button" disabled={!editor || composing || busy!==null || !cmsTableCan(editor,command)} onClick={()=>{if(editor && !runCmsTableCommand(editor,command))setError('표 형식이나 크기를 확인해 주세요.');}}>{label}</button>)}
      </div>}
      </div>

      {editor && tableContext && <TableSelectionControls editor={editor} target={tableContext} owner={{id:document.id,resource:document.resource,source:document.source,version:document.version}} scopeToken={props.previewScopeToken} authorityEpoch={operationEpoch.current} enabled={editable && !composing && busy===null && initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable} canAct={()=>canEditInlineLink() && lastSource.current.id===initialDocument.id && lastSource.current.resource===initialDocument.resource && lastSource.current.source===initialDocument.source && document.id===initialDocument.id && document.resource===initialDocument.resource && document.source===initialDocument.source && Object.is(lastHistoryScope.current,props.previewScopeToken)}/>}

      {tableInsert && <form ref={tableInsertForm} className="be-table-insert-form" role="dialog" aria-label="표 만들기" noValidate onSubmit={event=>{event.preventDefault();insertChosenTable();}} onKeyDown={event=>{if(event.key==='Escape' && !composingRef.current && !editor?.view.composing){event.preventDefault();closeTableInsert();}}}>
        <div className="be-table-insert-sizes">
          <label>행 수<input ref={tableRowsInput} type="text" inputMode="numeric" value={tableRows} maxLength={16} aria-describedby={tableInsertError?'be-table-insert-error':undefined} onChange={event=>{setTableRows(event.target.value);setTableInsertError('');}} onCompositionStart={()=>{tableInsertComposing.current=true;setComposing(true);}} onCompositionEnd={()=>{tableInsertComposing.current=false;setComposing(false);}}/></label>
          <label>열 수<input type="text" inputMode="numeric" value={tableCols} maxLength={16} aria-describedby={tableInsertError?'be-table-insert-error':undefined} onChange={event=>{setTableCols(event.target.value);setTableInsertError('');}} onCompositionStart={()=>{tableInsertComposing.current=true;setComposing(true);}} onCompositionEnd={()=>{tableInsertComposing.current=false;setComposing(false);}}/></label>
        </div>
        <label className="be-table-insert-header"><input type="checkbox" checked={tableHeader} onChange={event=>setTableHeader(event.target.checked)}/>첫 행을 제목으로</label>
        {tableInsertError && <p id="be-table-insert-error" role="alert">{tableInsertError}</p>}
        <div className="be-table-insert-actions"><button type="submit" disabled={composing || busy!==null}>표 넣기</button><button type="button" disabled={composing} aria-label="표 만들기 취소" onClick={closeTableInsert}>취소</button></div>
      </form>}
      {inlineLink && <form className="be-inline-link-form" role="dialog" aria-label="링크 편집" noValidate onSubmit={event=>{event.preventDefault();applyInlineLink();}} onKeyDown={event=>{if(event.key==='Escape' && !composingRef.current && !editor?.view.composing){event.preventDefault();closeInlineLink();}}}>
        <label>링크 주소<input ref={inlineLinkInput} type="url" value={inlineLinkUrl} maxLength={2048} placeholder="https://" aria-describedby={inlineLinkError?'be-inline-link-error':undefined} onChange={event=>{setInlineLinkUrl(event.target.value);setInlineLinkError('');}} onCompositionStart={()=>{inlineLinkComposing.current=true;setComposing(true);}} onCompositionEnd={()=>{inlineLinkComposing.current=false;setComposing(false);}}/></label>
        {inlineLinkError && <p id="be-inline-link-error" role="alert">{inlineLinkError}</p>}
        <div><button type="submit" disabled={composing || busy!==null}>링크 적용</button>{inlineLink.linked && <button type="button" disabled={composing || busy!==null} onClick={()=>applyInlineLink(true)}>링크 해제</button>}<button type="button" disabled={composing} aria-label="링크 편집 취소" onClick={()=>closeInlineLink()}>취소</button></div>
      </form>}

      {linkCardForm && <form className="be-link-card-form" role="dialog" aria-label="링크 카드 삽입" onKeyDown={event=>{if(event.key==='Escape' && !composing && busy===null && !editor?.view.composing){event.preventDefault();cancelMetadata();setLinkCardForm(false);setLinkCardError('');}}} onSubmit={event=>{event.preventDefault();insertLinkCard();}}>
        <p>제목과 출처를 표시하고, 조회한 설명이 있으면 함께 저장합니다.</p>
        <label>링크 카드 URL<input ref={linkCardUrlRef} type="url" value={linkCardUrl} maxLength={2048} placeholder="https://" required aria-describedby={linkCardError?'be-link-card-error':undefined} onChange={event=>{cancelMetadata();setLinkCardMetadata(null);setLinkCardThumbnail(null);formCurrent.current.url=event.target.value;setLinkCardUrl(event.target.value);}} onCompositionStart={()=>setComposing(true)} onCompositionEnd={()=>setComposing(false)}/></label>
        <label>링크 카드 제목<input value={linkCardTitle} maxLength={300} required aria-describedby={linkCardError?'be-link-card-error':undefined} onChange={event=>{formCurrent.current.titleSerial++;formCurrent.current.title=event.target.value;setLinkCardTitle(event.target.value);}} onCompositionStart={()=>setComposing(true)} onCompositionEnd={()=>setComposing(false)}/></label>
        {linkCardError && <p id="be-link-card-error" role="alert">{linkCardError}</p>}
        {linkCardMetadata?.fetchedAt && <aside className="be-link-metadata-preview" aria-label="조회한 링크 정보"><p>{linkCardMetadata.description??'제공된 설명이 없습니다.'}</p><small>정보 조회: {metadataTimeLabel(linkCardMetadata.fetchedAt)}</small></aside>}
        {linkCardThumbnail && <img className="be-thumbnail-preview" src={linkCardThumbnail.src} alt={linkCardThumbnail.alt}/>}
        <div>{!saveOnly && props.onLinkThumbnail && linkCardMetadata?.fetchedAt && <button type="button" disabled={composing || busy!==null || thumbnailDisplay?.state==='loading'} onClick={()=>void getThumbnail({kind:'form',url:formCurrent.current.url,title:formCurrent.current.title,titleSerial:formCurrent.current.titleSerial})}>{thumbnailDisplay?.state==='failure'?'썸네일 다시 가져오기':'썸네일 가져오기'}</button>}{props.onLinkMetadata && <button type="button" disabled={composing || busy!==null || !editor || metadataDisplay?.state==='loading' || !normalizeLinkCard(linkCardUrl,'링크')} onClick={getFormMetadata}>{metadataDisplay?.state==='failure' || metadataDisplay?.state==='canceled'?'링크 정보 다시 가져오기':'링크 정보 가져오기'}</button>}<button type="submit" disabled={composing || busy!==null || !editor}>카드 넣기</button><button type="button" disabled={composing || busy!==null} onClick={()=>{cancelMetadata();setLinkCardForm(false);setLinkCardError('');}} aria-label="카드 삽입 취소">취소</button></div>
      </form>}

      {metadataDisplay && <div ref={metadataStatusRef} tabIndex={-1} className="be-link-metadata-status" role="status" aria-live="polite" aria-busy={metadataDisplay.state==='loading'}>
        {metadataDisplay.state==='loading' && <span className="be-link-metadata-spinner" aria-hidden="true"/>}<p>{metadataDisplay.message}</p>
        {metadataDisplay.state==='loading' && <button type="button" disabled={composing || busy!==null || !editable} onClick={stopMetadata}>링크 조회 취소</button>}
        {props.onLinkMetadata && (metadataDisplay.state==='failure' || metadataDisplay.state==='canceled') && metadataDisplay.target.kind==='card' && selectedLinkCard?.node!==metadataDisplay.target.node && <button type="button" disabled={composing || busy!==null} onClick={()=>{
          const target=metadataDisplay.target;
          if(!editor || target.kind!=='card')return;
          const positions:number[]=[];editor.state.doc.forEach((node,pos)=>{if(node===target.node)positions.push(pos);});
          if(positions.length===1)void getMetadata({...target,pos:positions[0]!});else cancelMetadata();
        }}>링크 정보 다시 가져오기</button>}
      </div>}

      <EditorContent editor={editor} className="be-body" aria-label="본문" />

      {thumbnailDisplay && <div className="be-metadata-status" role="status" aria-label="링크 썸네일 상태" aria-live="polite" aria-busy={thumbnailDisplay.state==='loading'}>
        {thumbnailDisplay.state==='loading' && <span className="be-metadata-spinner" aria-hidden="true"/>}<span>{thumbnailDisplay.message}</span>
        {!saveOnly && props.onLinkThumbnail && thumbnailDisplay.state==='failure' && thumbnailDisplay.target.kind==='card' && !selectedLinkCard && <button type="button" disabled={composing || busy!==null} onClick={()=>{
          const target=thumbnailDisplay.target;
          if(!editor || target.kind!=='card')return;
          const positions:number[]=[];editor.state.doc.forEach((node,pos)=>{if(node===target.node)positions.push(pos);});
          if(positions.length===1)void getThumbnail({...target,pos:positions[0]!});else cancelThumbnail();
        }}>썸네일 다시 가져오기</button>}
      </div>}

      {selectedLinkCard && <aside className="be-link-card-controls" aria-label="링크 카드 편집">
        <strong>선택한 링크 카드</strong><p>{selectedLinkCard.attrs.title}</p>
        {selectedLinkCard.attrs.fetchedAt && <aside className="be-link-metadata-preview" aria-label="저장된 링크 정보"><p>{selectedLinkCard.attrs.description??'제공된 설명이 없습니다.'}</p><small>정보 조회: {metadataTimeLabel(selectedLinkCard.attrs.fetchedAt)}</small></aside>}
        <SelectedLinkCardTitle key={selectedLinkCard.pos+':'+selectedLinkCard.attrs.url} title={selectedLinkCard.attrs.title} url={selectedLinkCard.attrs.url} disabled={busy!==null} onEdit={updateLinkCardTitle} onTouch={()=>{cancelMetadata();const node=editor?.state.doc.nodeAt(selectedLinkCard.pos);if(node)humanCardTitles.current.add(node);}} onComposition={setComposing}/>
        {editor && <SelectedLinkCardDescription editor={editor} target={selectedLinkCard}
          owner={{resource:document.resource,id:document.id,version:document.version}} scopeToken={props.previewScopeToken??initialDocument}
          enabled={editable && initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable && !composing && busy===null}
          canAct={()=>editable && initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable
            && metadataAuthority.current.source===initialDocument && metadataAuthority.current.document.id===document.id
            && metadataAuthority.current.document.resource===document.resource && metadataAuthority.current.document.version===document.version
            && !busyRef.current && !composingRef.current && !editor.isDestroyed && editor.isEditable && !editor.view.composing && !editor.view.dom.closest('[inert]')}
          onComposition={setComposing} onUpdated={node=>{if(humanCardTitles.current.has(selectedLinkCard.node))humanCardTitles.current.add(node);cancelMetadata();}}/>}
        {editor && props.onLinkMetadata && <SelectedLinkCardUrl key={document.resource+':'+document.id+':'+document.version+':'+selectedLinkCard.pos+':'+selectedLinkCard.attrs.url}
          editor={editor} target={selectedLinkCard} owner={{resource:document.resource,id:document.id,version:document.version}} scopeToken={props.previewScopeToken??initialDocument}
          enabled={editable && initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable && !composing && busy===null}
          canAct={()=>canGetMetadata() && initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable
            && metadataAuthority.current.source===initialDocument && metadataAuthority.current.document.id===document.id
            && metadataAuthority.current.document.resource===document.resource && metadataAuthority.current.document.version===document.version}
          onRequest={props.onLinkMetadata} onComposition={setComposing} onUpdated={node=>{cancelMetadata();humanCardTitles.current.add(node);}}/>}
        {linkCardError && <p role="alert">{linkCardError}</p>}
        <div>{props.onLinkMetadata && <button type="button" disabled={composing || busy!==null || metadataDisplay?.state==='loading'} onClick={getSelectedMetadata}>{metadataDisplay?.state==='failure' || metadataDisplay?.state==='canceled'?'링크 정보 다시 가져오기':'링크 정보 가져오기'}</button>}
          {metadataDisplay?.state==='success' && metadataDisplay.proposedTitle && metadataDisplay.target.kind==='card' && editor?.state.doc.nodeAt(selectedLinkCard.pos)===metadataDisplay.target.node && <button type="button" disabled={composing || busy!==null} onClick={()=>applyLinkCardProposal('title')}>가져온 제목 적용</button>}
          {metadataDisplay?.state==='success' && metadataDisplay.proposedMetadata && metadataDisplay.target.kind==='card' && editor?.state.doc.nodeAt(selectedLinkCard.pos)===metadataDisplay.target.node && <button type="button" disabled={composing || busy!==null} onClick={()=>applyLinkCardProposal('metadata')}>가져온 설명 적용</button>}
          {!saveOnly && props.onLinkThumbnail && selectedLinkCard.attrs.fetchedAt && <button type="button" disabled={composing || busy!==null || thumbnailDisplay?.state==='loading'} onClick={getSelectedThumbnail}>{thumbnailDisplay?.state==='failure'?'썸네일 다시 가져오기':'썸네일 가져오기'}</button>}
          {thumbnailDisplay?.state==='success' && thumbnailDisplay.proposed && thumbnailDisplay.target.kind==='card' && editor?.state.doc.nodeAt(selectedLinkCard.pos)===thumbnailDisplay.target.node && <button type="button" disabled={composing || busy!==null} onClick={()=>changeThumbnail()}>가져온 썸네일 적용</button>}
          {!saveOnly && selectedLinkCard.attrs.thumbnail && <button type="button" disabled={composing || busy!==null} onClick={()=>changeThumbnail(true)}>썸네일 삭제</button>}
          <button type="button" disabled={composing || busy!==null} onClick={()=>changeLinkCard(true)}>일반 링크로 바꾸기</button><button type="button" disabled={composing || busy!==null} onClick={()=>changeLinkCard(false)}>카드 삭제</button></div>
      </aside>}

      {selectedPhoto && <aside className="be-photo-controls" aria-label="사진 편집">
        <strong>선택한 사진</strong>
        {editor && <SelectedPhotoAlt editor={editor} target={selectedPhoto}
          owner={{resource:document.resource,id:document.id,version:document.version}} scopeToken={props.previewScopeToken??initialDocument}
          enabled={editable && initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable && !composing && busy===null}
          canAct={()=>editable && initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable
            && metadataAuthority.current.source===initialDocument && metadataAuthority.current.document.id===document.id
            && metadataAuthority.current.document.resource===document.resource && metadataAuthority.current.document.version===document.version
            && editor.isEditable && !editor.isDestroyed && !busyRef.current && !composingRef.current && !editor.view.composing && !editor.view.dom.closest('[inert]')}
          onComposition={setComposing}/>}
        {editor && <SelectedPhotoCaption editor={editor} target={selectedPhoto}
          owner={{resource:document.resource,id:document.id,version:document.version}} scopeToken={props.previewScopeToken??initialDocument}
          enabled={editable && initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable && !composing && busy===null}
          canAct={()=>editable && initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable
            && metadataAuthority.current.source===initialDocument && metadataAuthority.current.document.id===document.id
            && metadataAuthority.current.document.resource===document.resource && metadataAuthority.current.document.version===document.version
            && editor.isEditable && !editor.isDestroyed && !busyRef.current && !composingRef.current && !editor.view.composing && !editor.view.dom.closest('[inert],[aria-disabled="true"]')}
          onComposition={setComposing}/>}
        <div className="be-photo-actions">
          {!selectedPhoto.gallery&&<button type="button" disabled={selectedPhoto.index===0 || composing} onClick={()=>editor && moveCmsPhoto(editor,-1)}>사진 위로</button>}
          {!selectedPhoto.gallery&&<button type="button" disabled={selectedPhoto.index===selectedPhoto.count-1 || composing} onClick={()=>editor && moveCmsPhoto(editor,1)}>사진 아래로</button>}
          <button type="button" disabled={composing} onClick={()=>editor && removeSelectedCmsPhoto(editor)}>사진 삭제</button>
        </div>
        {selectedPhoto.gallery && editor && <SelectedGalleryOrder editor={editor} target={selectedPhoto}
          owner={{resource:document.resource,id:document.id,version:document.version}} scopeToken={props.previewScopeToken??initialDocument}
          enabled={editable && initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable && !composing && busy===null}
          canAct={()=>editable && initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable
            && metadataAuthority.current.source===initialDocument && metadataAuthority.current.document.id===document.id
            && metadataAuthority.current.document.resource===document.resource && metadataAuthority.current.document.version===document.version
            && editor.isEditable && !editor.isDestroyed && !busyRef.current && !composingRef.current && !editor.view.composing && !editor.view.dom.closest('[inert]')}/>}
        <SelectedPhotoReplacement key={document.resource+':'+document.id+':'+document.version+':'+selectedPhoto.pos+':'+JSON.stringify(selectedPhoto.attrs)} resource={document.resource} id={document.id}
          enabled={!saveOnly && editable && initialDocument.operations.view && initialDocument.operations.edit && initialDocument.compatibility.editable && !composing && busy===null}
          onReplace={asset=>{
            if(saveAuthority.current.source.editingScope==='save-only' || saveAuthority.current.document.editingScope==='save-only' || saveOnly || !editor || !editable || !initialDocument.operations.view || !initialDocument.operations.edit || !initialDocument.compatibility.editable
              || initialDocument.id!==document.id || initialDocument.resource!==document.resource || composingRef.current || editor.view.composing || busyRef.current || busy!==null)return false;
            return replaceSelectedCmsPhoto(editor,selectedPhoto,asset,{resource:document.resource,id:document.id});
          }}/>
      </aside>}

      <section className="be-featured" aria-label="대표 사진">
        <h3>대표 사진</h3>
        {saveOnly&&document.source==='domain'&&/^legacy:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(document.id)?<LegacyFeaturedPhoto key={document.resource+':'+document.id} resource={document.resource} id={document.id} title={document.title}/>:featured && featuredSrc?<><img src={featuredSrc} alt={featured.alt || '대표 사진'}/><p>{featured.caption || featured.alt || '설명 없는 사진'}</p></>:<p>{featured?'대표 사진을 확인할 수 없습니다.':'선택한 대표 사진이 없습니다.'}</p>}
        <button type="button" hidden={!featured} disabled={saveOnly || !featured || composing || busy!==null} onClick={()=>{if(saveAuthority.current.source.editingScope==='save-only' || saveAuthority.current.document.editingScope==='save-only')return;setFeatured(null);featuredChanged.current=true;bump();}}>대표 사진 해제</button>
      </section>

      {!saveOnly && media && media.length > 0 && canEdit && (
        <div className="be-media" aria-label="미디어 보관함">
          {media.map((asset) => (
            <button
              type="button"
              key={asset.id}
              className="be-media-item"
              disabled={!normalizeCmsMediaUrl(asset.url)}
              onClick={() => { const src = normalizeCmsMediaUrl(asset.url); if (src) editor?.chain().focus().setImage({ src, alt: asset.alt }).run(); }}
              title={asset.caption || asset.alt}
            >
              {normalizeCmsMediaUrl(asset.url) ? <img src={normalizeCmsMediaUrl(asset.url)!} alt={asset.alt} width={asset.width} height={asset.height} /> : '사진 확인 필요'}
            </button>
          ))}
        </div>
      )}

      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />
      <input ref={galleryRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ''; }} />

      <div className="be-footer">
        {unresolvedPhotos>0&&<p role="alert">이전 사진 {unresolvedPhotos}장의 현재 연결을 확인할 수 없습니다. 사진 삭제·교체 또는 대표 사진 해제로 정리한 뒤 저장해 주세요.</p>}
        {conflict&&props.onConflictLatest&&<EditorConflictComparison owner={document} scopeToken={props.previewScopeToken??initialDocument} snapshot={()=>input('save')} load={props.onConflictLatest} disabled={!editable||composing||busy!==null} canAct={()=>!busyRef.current&&!composingRef.current&&!editor?.view.composing&&!editor?.view.dom.closest('[inert]')} onBusy={active=>{busyRef.current=active;setBusy(active?'conflict':null);props.onConflictBusyChange?.(active);}} onDenied={props.onPreviewAuthorityDenied} onRebase={latest=>{if((saveAuthority.current.source.editingScope==='save-only' || saveAuthority.current.document.editingScope==='save-only') && latest.editingScope!=='save-only' || !editable||busyRef.current||composingRef.current||editor?.view.composing||editor?.view.dom.closest('[inert]'))return;props.onConflictRebase?.(latest);setDocument(latest);setConflictBaseline(latest);if(!featuredChanged.current)setFeatured(latest.featuredPhoto??null);setConflict(false);setError('');setNotice('최신 버전을 기준으로 내 입력을 유지했습니다. 내용을 확인한 뒤 다시 저장해 주세요.');setDirty(true);}}/>}
        <p className="be-message" role="status" aria-live="polite">{error || notice}{composing ? ' · 입력 중…' : ''}</p>
        <div className="be-actions">
          <EditorDiscardChanges owner={document} scopeToken={props.previewScopeToken??initialDocument} dirty={dirty} blocked={busy!==null||composing||conflict||!!conflictBaseline} canDiscard={discardAllowed} inputRevision={discardRevision} onDiscard={discardChanges}/>
          {draftable ? (
            <button type="button" className="be-secondary" disabled={saveDisabled} onClick={() => save('draft')}>
              {busy === 'draft' ? '저장 중…' : '임시 저장'}
            </button>
          ) : (
            <button type="button" className="be-secondary" disabled={saveDisabled} title={saveOnly?"현재 게시 상태를 유지하며 제목과 본문을 저장합니다":"현재 공개 상태를 유지하며 저장합니다"} onClick={() => save('save')}>
              {busy === 'save' ? '저장 중…' : '저장'}
            </button>
          )}
          {document.status==='publish' && document.publicUrl && <a className="be-public-link" href={document.publicUrl} target="_blank" rel="noopener noreferrer">공개된 글 보기</a>}
          {contentPreview ?? <button type="button" className="be-secondary" disabled={!onPreview || busy !== null || composing} title={onPreview ? undefined : '미리보기는 아직 연결되지 않았습니다'} onClick={preview}>
            {busy === 'preview' ? '불러오는 중…' : '미리보기'}
          </button>}
          {canUnpublish && <button type="button" className="be-secondary" disabled={saveDisabled} onClick={()=>save('unpublish')}>{busy==='unpublish' && <span className="be-lifecycle-spinner" aria-hidden="true"/>}{busy==='unpublish'?'초안 전환 중…':'초안으로 전환'}</button>}
          {canPublish && <button type="button" className="be-primary" disabled={saveDisabled} onClick={() => save('publish')}>
            {busy === 'publish' && <span className="be-lifecycle-spinner" aria-hidden="true"/>}{busy === 'publish' ? '게시 중…' : '게시'}
          </button>}
        </div>
      </div>

      {previewUrl !== null && (
        <div className="be-preview" role="dialog" aria-label="미리보기">
          <div className="be-preview-head">
            <strong>비공개 미리보기</strong>
            <button type="button" onClick={() => setPreviewUrl(null)}>닫기</button>
          </div>
          <iframe className="be-preview-frame" title="미리보기 페이지" sandbox="allow-same-origin" src={previewUrl} />
        </div>
      )}
    </section>
  );
}
