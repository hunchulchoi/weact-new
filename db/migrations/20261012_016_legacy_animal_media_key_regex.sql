-- Fix repetition count in object_key regex check constraints.
-- PostgreSQL regex Spencer engine limits quantifier repetitions {m,n} to 255 (DUPMAX).
-- Align cms_legacy_public_animal_media with cms_legacy_public_content_media.
BEGIN;

SET ROLE weact_cms;

ALTER TABLE weact_cms.cms_legacy_public_animal_media
    DROP CONSTRAINT IF EXISTS cms_legacy_public_animal_media_object_key_320_check,
    DROP CONSTRAINT IF EXISTS cms_legacy_public_animal_media_object_key_640_check;

ALTER TABLE weact_cms.cms_legacy_public_animal_media
    ADD CONSTRAINT cms_legacy_public_animal_media_object_key_320_check
    CHECK (object_key_320 ~ '^weact-new/[A-Za-z0-9._/-]+$' AND octet_length(object_key_320) <= 1033 AND object_key_320 !~ '(^|/)\.\.?(/|$)' AND object_key_320 !~ '//|/$'),
    ADD CONSTRAINT cms_legacy_public_animal_media_object_key_640_check
    CHECK (object_key_640 ~ '^weact-new/[A-Za-z0-9._/-]+$' AND octet_length(object_key_640) <= 1033 AND object_key_640 !~ '(^|/)\.\.?(/|$)' AND object_key_640 !~ '//|/$');

RESET ROLE;

COMMIT;
