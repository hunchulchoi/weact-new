-- Next-owned presentation settings for the five public stories categories.
BEGIN;
CREATE TABLE weact_cms.cms_owned_board_layouts (
    resource text PRIMARY KEY CHECK (resource IN (
        'stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'
    )),
    layout text NOT NULL CHECK (layout IN ('gallery','board','feed')),
    version bigint NOT NULL CHECK (version BETWEEN 1 AND 9007199254740991),
    updated_by text REFERENCES weact_cms.cms_owned_identities(actor_id) ON DELETE RESTRICT,
    updated_at timestamptz NOT NULL
);
INSERT INTO weact_cms.cms_owned_board_layouts(resource,layout,version,updated_by,updated_at) VALUES
    ('stories.rescue','gallery',1,NULL,statement_timestamp()),
    ('stories.animal_updates','feed',1,NULL,statement_timestamp()),
    ('stories.press','feed',1,NULL,statement_timestamp()),
    ('stories.notice','board',1,NULL,statement_timestamp()),
    ('stories.report','board',1,NULL,statement_timestamp());
COMMIT;
