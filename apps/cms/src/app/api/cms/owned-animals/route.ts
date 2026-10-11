import {ownedAnimalCreateRequest,ownedAnimalEditRequest,ownedAnimalListRequest} from '@/server/owned-animal-http';
export const dynamic='force-dynamic';
export const GET=ownedAnimalListRequest;
export const POST=ownedAnimalCreateRequest;
export const PUT=ownedAnimalEditRequest;
