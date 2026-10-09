import type { CmsMediaLibraryItem } from './media-library';

/** Fixture-only upload: credentials, filenames and storage locations stay on the server. */
export type CmsMediaUploadQuery = { resource: string; id: string; version: string; mutationId: string };
export type CmsMediaUploadMime = 'image/jpeg' | 'image/png' | 'image/webp';
export type CmsMediaUploadResult = {
  resource: string; id: string; mutationId: string; expiresAt: number; pending: true;
  asset: CmsMediaLibraryItem;
};
