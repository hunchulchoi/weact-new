import {publicSearchRequest,publicSearchMethodNotAllowed} from '@/server/public-search-http';
export const dynamic='force-dynamic';
export const GET=publicSearchRequest;
export const HEAD=()=>publicSearchMethodNotAllowed(true);
export const POST=()=>publicSearchMethodNotAllowed();
export const PUT=POST;
export const PATCH=POST;
export const DELETE=POST;
export const OPTIONS=POST;
