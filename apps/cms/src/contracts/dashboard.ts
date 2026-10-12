import type {ContentSummary} from './cms';

export type DashboardContentMode='published'|'modified';

/** Counts describe the records visible to this actor now; axes may overlap. */
export type AnimalDashboardCounts={total:number;inCare:number;adopted:number;underReview:number;recruiting?:number};
export type AnimalDashboardSummary={counts:AnimalDashboardCounts;latestModifiedAt:string};
export type DashboardAnimalCard=({status:'ready'} & AnimalDashboardSummary)|{status:'not_imported'}|{status:'unavailable'};
export type DashboardContentCard={resource:string;label:string} & (
  {status:'ready';total:number;items:ContentSummary[]}|{status:'unavailable'}
);
export type CmsDashboard={
  contentMode?:DashboardContentMode;
  actorLabel:string;
  asOf:string;
  timeZone:'Asia/Seoul';
  animals:DashboardAnimalCard|null;
  content:DashboardContentCard[];
  donations:{status:'not_connected'};
};
