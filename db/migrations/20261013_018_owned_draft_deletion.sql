BEGIN;
ALTER TABLE weact_cms.cms_owned_drafts ADD COLUMN deleted_at timestamptz;
ALTER TABLE weact_cms.cms_owned_drafts ADD CONSTRAINT cms_owned_drafts_deleted_at_check
 CHECK (deleted_at IS NULL OR (source='next' AND deleted_at>=created_at));
COMMIT;
