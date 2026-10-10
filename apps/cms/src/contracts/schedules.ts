/** Timed events use UTC seconds and are edited in Asia/Seoul. */
export type SchedulePublication='draft'|'enabled'|'stopped';
export type ScheduleFields={title:string;description:string;startsAt:string|null;endsAt:string|null;location:string|null;detailsUrl:string|null;publication:SchedulePublication};
export type ScheduleRecord=ScheduleFields & {id:string;version:number;updatedAt:string};
export type SchedulePage={items:ScheduleRecord[];operations:{view:true;create:boolean;edit:boolean;stop:boolean};asOf:string};
export type ScheduleSaveInput=ScheduleFields & {id:string|null;version:number|null;mutationId:string};
