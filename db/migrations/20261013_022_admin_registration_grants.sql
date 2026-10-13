-- Explicitly approved registration permissions for the existing demo admin.
-- Preserve unrelated resource flags and account-management permissions.
BEGIN;

DO $$
DECLARE
    current_policy jsonb;
    next_policy jsonb;
    resource_name text;
BEGIN
    SELECT cms_policy INTO current_policy
    FROM weact_cms.cms_owned_accounts
    WHERE actor_id = 'weact-demo-admin' COLLATE "C"
    FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;
    IF current_policy->'version' IS DISTINCT FROM '1'::jsonb THEN
        RAISE EXCEPTION 'Administrator policy must be reviewed before registration grants';
    END IF;
    next_policy := current_policy;
    FOREACH resource_name IN ARRAY ARRAY['animals','popups','schedules'] LOOP
        IF current_policy->'resources'->resource_name->'view' IS DISTINCT FROM 'true'::jsonb THEN
            RAISE EXCEPTION 'Administrator resource must already be visible';
        END IF;
        next_policy := jsonb_set(next_policy, ARRAY['resources',resource_name,'create'], 'true'::jsonb);
    END LOOP;
    IF next_policy IS NOT DISTINCT FROM current_policy THEN RETURN; END IF;

    UPDATE weact_cms.cms_owned_accounts SET cms_policy = next_policy
    WHERE actor_id = 'weact-demo-admin' COLLATE "C";
    UPDATE weact_cms.cms_owned_identities
    SET identity_version = 'sha256:' || encode(sha256(convert_to(identity_version || next_policy::text || ':admin-registration-20261013', 'UTF8')), 'hex')
    WHERE actor_id = 'weact-demo-admin' COLLATE "C";
    UPDATE weact_cms.cms_owned_sessions
    SET revoked_at = floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint
    WHERE actor_id = 'weact-demo-admin' COLLATE "C" AND revoked_at IS NULL;
END $$;

COMMIT;
