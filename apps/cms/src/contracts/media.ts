/** Canonical attachment identity only. Never contains a storage key, URL or credential. */
export type CmsMediaIdentity = {
  resource: string; id: string; attachment: number; uuid: string; version: number; sha: string;
  variant: 'card_320' | 'card_640' | 'detail_960' | 'detail_1600';
};
