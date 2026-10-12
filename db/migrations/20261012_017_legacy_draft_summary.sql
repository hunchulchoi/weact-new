-- Additive legacy draft metadata. Existing drafts and original catalogue rows are preserved.
BEGIN;
ALTER TABLE weact_cms.cms_owned_drafts ADD COLUMN legacy_summary text;
ALTER TABLE weact_cms.cms_owned_drafts ADD CONSTRAINT cms_owned_drafts_legacy_summary_check
 CHECK (legacy_summary IS NULL OR (source='legacy' AND octet_length(legacy_summary)<=65536));
COMMIT;
