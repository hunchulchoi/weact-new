/** Metadata and inert preview HTML only; historical media is connected by the native restore transaction. */
export type RevisionSummary={id:number;parentId:number;title:string;modifiedAt:string|null;revisionVersion?:string;status?:'draft'|'publish'|null;restorable:boolean};
export type RevisionPage={contentId:string;items:RevisionSummary[];version?:string;canRestore:boolean};
export type RevisionDetail={contentId:string;resource:string;version:string;revisionId:number;revisionVersion:string;title:string;modifiedAt:string|null;status:'draft'|'publish';html:string;featuredMediaId:number;photoCount:number;restorable:boolean};
export type EditorRestoreInput={id:string;resource:string;version:string;revisionId:number;revisionVersion:string;mutationId:string};
