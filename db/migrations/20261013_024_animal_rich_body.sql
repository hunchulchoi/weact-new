BEGIN;
ALTER TABLE weact_cms.cms_owned_animals ADD COLUMN body_html text
 CHECK (body_html IS NULL OR octet_length(body_html) BETWEEN 1 AND 65536);
COMMIT;
