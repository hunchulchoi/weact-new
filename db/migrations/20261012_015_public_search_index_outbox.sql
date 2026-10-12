BEGIN;

CREATE TABLE weact_cms.cms_public_search_index_outbox (
  content_id uuid PRIMARY KEY,
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  requested_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  available_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  lease_token uuid,
  lease_until timestamptz,
  CHECK ((lease_token IS NULL) = (lease_until IS NULL))
);

CREATE INDEX cms_public_search_index_outbox_ready_idx
  ON weact_cms.cms_public_search_index_outbox (available_at, content_id)
  WHERE lease_token IS NULL;

CREATE FUNCTION weact_cms.enqueue_public_search_index_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, weact_cms AS $$
DECLARE
  changed_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF TG_TABLE_NAME = 'cms_owned_drafts' THEN
      changed_id := OLD.id;
    ELSE
      changed_id := OLD.content_id;
    END IF;
  ELSE
    IF TG_TABLE_NAME = 'cms_owned_drafts' THEN
      changed_id := NEW.id;
    ELSE
      changed_id := NEW.content_id;
    END IF;
  END IF;
  INSERT INTO weact_cms.cms_public_search_index_outbox (content_id)
  VALUES (changed_id)
  ON CONFLICT (content_id) DO UPDATE SET
    revision = weact_cms.cms_public_search_index_outbox.revision + 1,
    requested_at = statement_timestamp(),
    available_at = statement_timestamp(),
    attempts = 0,
    lease_token = NULL,
    lease_until = NULL;
  RETURN NULL;
END;
$$;

CREATE TRIGGER cms_owned_publications_search_index_outbox
  AFTER INSERT OR UPDATE OR DELETE ON weact_cms.cms_owned_publications
  FOR EACH ROW EXECUTE FUNCTION weact_cms.enqueue_public_search_index_change();

CREATE TRIGGER cms_legacy_content_catalog_search_index_outbox
  AFTER INSERT OR UPDATE OR DELETE ON weact_cms.cms_legacy_content_catalog
  FOR EACH ROW EXECUTE FUNCTION weact_cms.enqueue_public_search_index_change();

CREATE TRIGGER cms_owned_drafts_search_index_outbox
  AFTER INSERT OR UPDATE OR DELETE ON weact_cms.cms_owned_drafts
  FOR EACH ROW EXECUTE FUNCTION weact_cms.enqueue_public_search_index_change();

COMMIT;
