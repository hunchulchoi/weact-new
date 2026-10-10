/** Sanitized, optional text metadata. URL identity comes from the validated fetched URL. */
export interface LinkMetadataResult {
  url:string;
  title:string|null;
  description:string|null;
  source:string;
  provider:'web'|'youtube';
  videoId:string|null;
  fetchedAt:string;
}
