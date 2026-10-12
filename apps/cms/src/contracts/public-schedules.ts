import type {ScheduleRecord} from './schedules';

export type PublicSchedule=Pick<ScheduleRecord,'id'|'title'|'description'|'location'|'detailsUrl'|'updatedAt'> & {startsAt:string;endsAt:string};
export type PublicSchedulesPage={items:PublicSchedule[]};
