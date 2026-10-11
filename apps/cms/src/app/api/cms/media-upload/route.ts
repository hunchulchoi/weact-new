import { legacyMediaMethodNotAllowed, legacyMediaUnmappedResponse } from '@/server/legacy-media-unmapped-http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** New uploads must use the Next-owned draft route and its PostgreSQL receipt. */
export function POST(): Response { return legacyMediaUnmappedResponse(); }
export function GET(): Response { return legacyMediaMethodNotAllowed(false, 'POST'); }
export function HEAD(): Response { return legacyMediaMethodNotAllowed(true, 'POST'); }
export function PUT(): Response { return legacyMediaMethodNotAllowed(false, 'POST'); }
export function PATCH(): Response { return legacyMediaMethodNotAllowed(false, 'POST'); }
export function DELETE(): Response { return legacyMediaMethodNotAllowed(false, 'POST'); }
export function OPTIONS(): Response { return legacyMediaMethodNotAllowed(false, 'POST'); }
