type VisibilityBase={id:string;resource:string;version:string;mutationId:string};
/** A schedule supplies UTC seconds; the native server validates time and chooses the local date. */
export type EditorVisibilityInput=VisibilityBase & ({intent:'private'|'draft'|'cancelSchedule'}|{intent:'schedule';scheduledAt:string});
export type VisibilityFlags={private:boolean;draft:boolean;schedule:boolean;cancelSchedule:boolean};
