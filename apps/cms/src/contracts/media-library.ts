import type { CmsMediaIdentity } from './media';

/** Saved media belonging to one authorized WordPress CMS document. */
export type CmsMediaLibraryQuery = { resource: string; id: string; page: number; perPage: number };
export type CmsMediaLibraryItem = {
  id: number; alt: string; caption: string; width: number; height: number;
  thumbnail: CmsMediaIdentity; image: CmsMediaIdentity;
};
export type CmsMediaLibraryPage = CmsMediaLibraryQuery & {
  items: CmsMediaLibraryItem[]; total: number; hasMore: boolean;
};
