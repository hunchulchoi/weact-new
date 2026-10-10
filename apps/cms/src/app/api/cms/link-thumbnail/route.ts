import {linkThumbnailRequest,linkThumbnailMethodNotAllowed} from '@/server/link-thumbnail-http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const POST=linkThumbnailRequest;
export function GET(){return linkThumbnailMethodNotAllowed();}
export function HEAD(){return linkThumbnailMethodNotAllowed(true);}
export const PUT=GET;
export const PATCH=GET;
export const DELETE=GET;
export const OPTIONS=GET;
