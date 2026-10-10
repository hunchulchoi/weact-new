/** Public search consumes the existing native Relevanssi/Nori ranking. */
export type PublicSearchMode='suggest'|'results';
export type PublicSearchQuery={q:string;page:number;mode:PublicSearchMode};
/** Text only; render highlight with a React <mark>, never raw HTML. */
export type PublicSearchSegment={text:string;highlight:boolean};
export type PublicSearchItem={title:string;excerpt:string;label:string;url:string;titleSegments:PublicSearchSegment[];excerptSegments:PublicSearchSegment[]};
export type PublicSearchPage={query:string;mode:PublicSearchMode;page:number;hasMore:boolean;terms:string[];items:PublicSearchItem[]};
