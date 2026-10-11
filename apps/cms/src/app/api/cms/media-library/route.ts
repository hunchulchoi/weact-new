import { legacyMediaMethodNotAllowed, legacyMediaUnmappedResponse } from '@/server/legacy-media-unmapped-http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** The new owner-scoped library is `/owned-drafts/{id}/media`; legacy rows fail closed. */
export function GET(): Response { return legacyMediaUnmappedResponse(); }
export function HEAD(): Response { return legacyMediaUnmappedResponse(true); }
export function POST(): Response { return legacyMediaMethodNotAllowed(false, 'GET, HEAD'); }
export function PUT(): Response { return legacyMediaMethodNotAllowed(false, 'GET, HEAD'); }
export function PATCH(): Response { return legacyMediaMethodNotAllowed(false, 'GET, HEAD'); }
export function DELETE(): Response { return legacyMediaMethodNotAllowed(false, 'GET, HEAD'); }
export function OPTIONS(): Response { return legacyMediaMethodNotAllowed(false, 'GET, HEAD'); }
