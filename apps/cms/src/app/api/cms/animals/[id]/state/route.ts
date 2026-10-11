import {animalManagementStateRequest as animalStateRequest,animalPostNotAllowed as animalStateMethodNotAllowed} from '@/server/animal-management-http';
export const dynamic='force-dynamic';
export const POST=animalStateRequest;
export const GET=animalStateMethodNotAllowed;
export const PUT=animalStateMethodNotAllowed;
export const PATCH=animalStateMethodNotAllowed;
export const DELETE=animalStateMethodNotAllowed;
export const HEAD=animalStateMethodNotAllowed;
export const OPTIONS=animalStateMethodNotAllowed;
