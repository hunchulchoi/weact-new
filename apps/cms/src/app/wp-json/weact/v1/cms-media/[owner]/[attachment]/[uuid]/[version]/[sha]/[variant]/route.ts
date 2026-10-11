import {legacyCmsMediaMethodNotAllowed,legacyCmsMediaRequest} from '@/server/legacy-cms-media-http';

export const dynamic='force-dynamic';
export async function GET(request:Request){return legacyCmsMediaRequest(request);}
export const HEAD=legacyCmsMediaMethodNotAllowed;
export const POST=legacyCmsMediaMethodNotAllowed;
export const PUT=POST;
export const PATCH=POST;
export const DELETE=POST;
export const OPTIONS=POST;
