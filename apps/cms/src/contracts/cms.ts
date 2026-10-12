import type {CmsCurrentMediaReceipt} from './media-selection-receipt';
import type {CmsPreviewInput,CmsPreviewResult} from './cms-preview';
import type {LinkThumbnailInput} from './link-thumbnail';
import type {CmsMediaUploadResult} from './media-upload';
import type {LinkMetadataInput,LinkMetadataResult} from './link-metadata';
import type { CmsMediaIdentity } from './media';
import type { CmsMediaLibraryItem } from './media-library';
import type { VisibilityFlags } from './cms-visibility';
import type {BulkPublicationIntent,BulkPublicationTarget} from './cms-bulk-publication';
export type { EditorCreateInput } from './cms-create';
export type { EditorTrashInput } from './cms-trash';
export type {EditorVisibilityInput,VisibilityFlags} from './cms-visibility';
/** Serializable CMS contracts; authentication and source credentials stay on the server. */
export type StoryCategory = 'rescue' | 'animal_updates' | 'press' | 'notice' | 'report';
export type CmsStatus = 'publish' | 'draft' | 'private' | 'pending' | 'future' | 'trash' | 'archived' | 'hidden';
export type CmsSource = 'wordpress' | 'domain';
export type Operations = { view: boolean; create: boolean; edit: boolean; delete: boolean };
export type CmsResource = {
  id: string; label: string; group: string; type: 'page' | 'stories' | 'animals' | 'donations';
  placement: string; publicUrl: string | null; operations: Operations;
  bulkPublication?: boolean;
};
export type CmsFilters = {
  q: string; status: 'all' | CmsStatus;
  sort: 'modified_desc' | 'modified_asc' | 'published_desc' | 'title_asc' | 'title_desc';
};
export type ContentSummary = {
  id: string; source: CmsSource; sourceId: number | null; publicId: string | null;
  resource: string; title: string; status: CmsStatus; category: StoryCategory | null;
  author: string | null; createdAt: string | null; modifiedAt: string | null; publishedAt: string | null;
  publicUrl: string | null; version: string; operations: Operations;
  legacySourceUrl?:string; legacySourceStatus?:string;
};
export type ContentPage = {
  items: ContentSummary[]; total: number; page: number; perPage: number; hasMore: boolean;
};
export type ContentCompatibility = { editable: boolean; warnings: string[] };
export type EditorDocument = ContentSummary & { summary?:string; html: string; compatibility: ContentCompatibility; editingScope?:'save-only'; legacyMediaReferences?:unknown[]; featuredPhoto?:CmsMediaLibraryItem|null; lifecycle?:{publish:boolean;unpublish:boolean};trash?:{trash:boolean;untrash:boolean};visibility?:VisibilityFlags;scheduledAt?:string|null };
export type EditorSaveInput = {
  id: string; resource: string; version: string; title: string; html: string;
  summary?:string; category: StoryCategory | null; intent: 'draft' | 'save' | 'publish' | 'unpublish'; mutationId?: string; featuredMedia?:CmsMediaIdentity|null;
};
export type MediaAsset = {
  id: number; url: string; alt: string; caption: string; width: number; height: number;
};
export type BlogEditorProps = {
  initialDocument: EditorDocument;
  currentMediaReceipts?:readonly CmsCurrentMediaReceipt[];
  allowPublish?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onSave?: (input: EditorSaveInput) => Promise<EditorDocument>;
  onConflictLatest?:(input:EditorSaveInput,signal:AbortSignal)=>Promise<EditorDocument>;
  onConflictRebase?:(latest:EditorDocument)=>void;
  onConflictBusyChange?:(busy:boolean)=>void;
  onLinkThumbnail?: (input:LinkThumbnailInput,signal:AbortSignal)=>Promise<CmsMediaUploadResult|null>;
  onLinkMetadata?: (input:LinkMetadataInput,signal:AbortSignal)=>Promise<LinkMetadataResult>;
  onPreview?: (input: EditorSaveInput) => Promise<string>;
  onContentPreview?: (input:CmsPreviewInput & {id:string},signal:AbortSignal)=>Promise<CmsPreviewResult>;
  onPreviewAuthorityDenied?: (status:401|403)=>void;
  previewScopeToken?: unknown;
  onUpload?: (files: File[]) => Promise<MediaAsset[]>;
  onRequestMediaUpload?: (input:{resource:string;id:string;version:string;mode:'photo'|'gallery'})=>boolean;
  media?: MediaAsset[];
  photoToInsert?: {token:string;asset:CmsMediaLibraryItem;version?:string}|null;
  onPhotoInserted?: (token:string)=>void;
  featuredToSelect?: {token:string;asset:CmsMediaLibraryItem|null;version?:string}|null;
  galleryToInsert?: {token:string;assets:CmsMediaLibraryItem[];version?:string}|null;
  onFeaturedSelected?: (token:string)=>void;
  onGalleryInserted?: (token:string)=>void;
};
export type CmsGridColumnVisibility = {author:boolean;modifiedAt:boolean;publicUrl:boolean};
export type ContentGridProps = {
  resource: CmsResource; result: ContentPage | null; loading: boolean; error: string | null;
  filters: CmsFilters; onFiltersChange: (filters: CmsFilters) => void;
  onPageChange: (page: number) => void; onRetry: () => void;
  onEdit?: (id: string) => void; onCreate?: () => void;
  onBulkPublication?: (intent:BulkPublicationIntent,targets:BulkPublicationTarget[])=>void;
  bulkBusy?:boolean;
  columnVisibility?:CmsGridColumnVisibility;
  onColumnVisibilityChange?:(visibility:CmsGridColumnVisibility)=>void;
  returnFocus?:{id:string;token:object;origin:Element|null}|null;
};
export type WorkspaceShellProps = {
  resources: CmsResource[]; selectedResourceId: string | null;
  onSelect: (id: string) => void; actorLabel: string; onLogout?: () => void;
  children: import('react').ReactNode;
};
