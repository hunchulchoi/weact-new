import 'server-only';
import {animalManagementReadRequest,animalGetNotAllowed} from './animal-management-http';

export const animalRequest=animalManagementReadRequest;
export function animalMethodNotAllowed(request?:Request):Response{return animalGetNotAllowed(request??new Request('https://weact.invalid/api/cms/animals',{method:'POST'}));}
