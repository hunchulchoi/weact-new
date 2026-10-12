/** Popup copy is plain text; its destination is a link, never a fetched embed. */
export type PopupPublication='draft'|'enabled'|'stopped';
export type PopupFields={title:string;message:string;startsAt:string|null;endsAt:string|null;buttonLabel:string|null;buttonUrl:string|null;publication:PopupPublication};
export type PopupRecord=PopupFields & {id:string;version:number;updatedAt:string};
export type PopupPage={items:PopupRecord[];operations:{view:true;create:boolean;edit:boolean;stop:boolean};asOf:string};
export type PopupSaveInput=PopupFields & {id:string|null;version:number|null;mutationId:string};
export type PublicPopupRecord=Pick<PopupRecord,'id'|'title'|'message'|'startsAt'|'endsAt'|'buttonLabel'|'buttonUrl'>;
