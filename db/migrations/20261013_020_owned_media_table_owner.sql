BEGIN;
-- Match the existing CMS storage owner even when migrations run through an admin connection.
DO $$
DECLARE cms_owner text;
BEGIN
 SELECT pg_get_userbyid(relowner) INTO STRICT cms_owner FROM pg_class WHERE oid='weact_cms.cms_owned_drafts'::regclass;
 EXECUTE format('ALTER TABLE weact_cms.cms_owned_media_rights OWNER TO %I',cms_owner);
 EXECUTE format('ALTER TABLE weact_cms.cms_owned_publication_media OWNER TO %I',cms_owner);
 EXECUTE format('ALTER TABLE weact_cms.cms_owned_draft_metadata OWNER TO %I',cms_owner);
END
$$;
COMMIT;
