import {EMPTY_ANIMAL_FILTERS} from '@/contracts/domain-animals';
import {animalGridUrl} from './animal-grid-navigation';

export type AnimalDashboardMetric = 'total'|'inCare'|'adopted'|'underReview'|'recruiting';

/** Counts describe current management states, including private animals. */
export function dashboardAnimalLink(metric:AnimalDashboardMetric):string {
  if (typeof metric !== 'string') throw new Error('Invalid animal dashboard metric');
  const filters = {...EMPTY_ANIMAL_FILTERS};
  switch (metric) {
    case 'total': break;
    case 'inCare': filters.protection = 'in_care'; break;
    case 'adopted': filters.adoption = 'adopted'; break;
    case 'underReview': filters.application = 'under_review'; break;
    case 'recruiting': filters.publicTab = 'available'; break;
    default: throw new Error('Invalid animal dashboard metric');
  }
  return animalGridUrl({filters,id:null});
}
