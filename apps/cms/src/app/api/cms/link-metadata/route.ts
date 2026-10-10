import {linkMetadataRequest,linkMetadataMethodNotAllowed} from '@/server/link-metadata-http';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const POST=linkMetadataRequest;
export function GET(){return linkMetadataMethodNotAllowed();}
export function HEAD(){return linkMetadataMethodNotAllowed(true);}
export const PUT=GET;
export const PATCH=GET;
export const DELETE=GET;
export const OPTIONS=GET;
