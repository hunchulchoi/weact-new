type IconName='bold'|'italic'|'underline'|'strike'|'left'|'center'|'right'|'bullet'|'ordered'|'photo'|'gallery'|'table'|'link'|'card'|'undo'|'redo';
const paths:Record<IconName,string>={
 bold:'M6 4h6a4 4 0 0 1 0 8H6m6 0a4 4 0 0 1 0 8H6V4',
 italic:'M10 4h8M6 20h8M14 4 10 20',
 underline:'M6 4v7a6 6 0 0 0 12 0V4M4 21h16',
 strike:'M17 6c-1-2-3-3-5-3-3 0-5 2-5 4 0 3 3 4 5 5m-8 0h16m-3 3c0 3-2 6-5 6-2 0-4-1-5-3',
 left:'M4 5h16M4 10h10M4 15h16M4 20h10',
 center:'M4 5h16M7 10h10M4 15h16M7 20h10',
 right:'M4 5h16M10 10h10M4 15h16M10 20h10',
 bullet:'M4 6h.01M4 12h.01M4 18h.01M9 6h11M9 12h11M9 18h11',
 ordered:'M3 4h1v5M3 9h2M3 15c0-3 3-3 3-1 0 1-3 3-3 4h3M10 6h10M10 17h10',
 photo:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM3 17l6-6 4 4 3-3 5 5M16 7h.01',
 gallery:'M7 3h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM5 15l5-5 4 4 3-3 4 4M2 7v13a2 2 0 0 0 2 2h13M16 7h.01',
 table:'M4 4h16v16H4ZM4 9h16M4 14h16M9 4v16M14 4v16',
 link:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-3 3M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l3-3',
 card:'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM3 10h18M7 15h5M7 17h9M7 7h.01',
 undo:'M9 4 4 9l5 5M4 9h10a6 6 0 0 1 0 12',
 redo:'M15 4l5 5-5 5M20 9H10a6 6 0 0 0 0 12',
};
export function EditorToolbarIcon({name}:{name:IconName}){
 return <svg className="be-tool-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={paths[name]}/></svg>;
}
