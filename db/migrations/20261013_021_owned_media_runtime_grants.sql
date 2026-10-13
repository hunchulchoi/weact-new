BEGIN;
-- The Stage app uses a separate runtime role, not the migration/storage owner.
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='weact_cms_runtime') THEN
  GRANT SELECT,INSERT,UPDATE ON weact_cms.cms_owned_draft_metadata,weact_cms.cms_owned_media_rights TO weact_cms_runtime;
  GRANT SELECT,INSERT ON weact_cms.cms_owned_publication_media TO weact_cms_runtime;
 END IF;
END
$$;
COMMIT;
