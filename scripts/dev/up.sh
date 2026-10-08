#!/usr/bin/env bash
# WK158999-2 stage mode: wordpress/nginx/wpcli backed by stage.devfor.link
# MariaDB + the existing private stage S3 bucket. .env supplies DB_*/S3_*;
# .env.runtime (git-ignored, umask 077) is generated once with new WP_ADMIN_*
# creds + WEBPORT. Idempotent; never deletes remote data/tables/objects and
# never prints secret values.
set -euo pipefail
cd "$(dirname "$0")/../.."

COMPOSE="docker compose --env-file .env --env-file .env.runtime -f compose.yaml"

if [ ! -f .env ]; then
    echo "ERROR: .env missing (needs DB_*/DATABASE_URL/S3_* for stage)" >&2
    exit 1
fi

if [ ! -f .env.runtime ]; then
    umask 077
    {
        echo "# weact stage runtime — generated $(date -u '+%Y-%m-%dT%H:%M:%SZ'), git-ignored"
        echo "WP_ADMIN_USER=weact-admin"
        echo "WP_ADMIN_PASSWORD=$(openssl rand -hex 16)"
        echo "WP_ADMIN_EMAIL=dev@localhost.invalid"
        echo "WEBPORT=18080"
    } > .env.runtime
    echo "created .env.runtime (git-ignored; values are never printed)"
fi

# Guard: remote targets must be exactly stage.devfor.link before any action.
# Never print the secret values themselves.
EXPECTED_STAGE_HOST="stage.devfor.link"

read_env() { grep -E "^$1=" "$2" 2>/dev/null | head -1 | cut -d= -f2-; }
DB_H="$(read_env DB_HOST .env)"
DB_P="$(read_env DB_PORT .env)"; DB_P="${DB_P:-3306}"
S3_E="$(read_env S3_ENDPOINT .env)"

if [ -z "$DB_H" ]; then
    echo "ERROR: DB_HOST missing in .env" >&2; exit 1
fi
if [ "$DB_H" != "$EXPECTED_STAGE_HOST" ]; then
    echo "ERROR: DB_HOST is not the expected stage host" >&2; exit 1
fi
case "$DB_P" in
    ''|*[!0-9]*) echo "ERROR: DB_PORT is not numeric" >&2; exit 1 ;;
esac
if ! nc -z -w 5 "$DB_H" "$DB_P" 2>/dev/null; then
    echo "ERROR: cannot reach stage DB host:port" >&2; exit 1
fi

if [ -z "$S3_E" ]; then
    echo "ERROR: S3_ENDPOINT missing in .env" >&2; exit 1
fi
case "$S3_E" in
    http://*|https://*) ;;
    *) echo "ERROR: S3_ENDPOINT must use http:// or https://" >&2; exit 1 ;;
esac
s3_scheme="${S3_E%%://*}"
s3_hp="${S3_E#*://}"; s3_hp="${s3_hp%%/*}"
s3_host="${s3_hp%%:*}"; s3_port="${s3_hp##*:}"
if [ "$s3_host" = "$s3_port" ]; then
    if [ "$s3_scheme" = "https" ]; then s3_port=443; else s3_port=80; fi
fi
if [ "$s3_host" != "$EXPECTED_STAGE_HOST" ]; then
    echo "ERROR: S3 endpoint host is not the expected stage host" >&2; exit 1
fi
case "$s3_port" in
    ''|*[!0-9]*) echo "ERROR: S3 endpoint port is not numeric" >&2; exit 1 ;;
esac
if ! nc -z -w 5 "$s3_host" "$s3_port" 2>/dev/null; then
    echo "ERROR: cannot reach configured S3 endpoint" >&2; exit 1
fi

mkdir -p wp-content/plugins/weact-core wp-content/themes/weact

echo "starting wordpress/nginx (stage-backed) ..."
$COMPOSE up -d --wait wordpress nginx

echo "installing WordPress on stage DB if needed ..."
$COMPOSE run --rm -T --entrypoint sh wpcli -c '
    if ! wp core is-installed 2>/dev/null; then
        wp core install --url="http://localhost:${WEACT_HTTP_PORT}" --title="WEACT stage" \
            --admin_user="$WP_ADMIN_USER" --admin_password="$WP_ADMIN_PASSWORD" \
            --admin_email="$WP_ADMIN_EMAIL" --skip-email
    fi
    wp rewrite structure "/%postname%/" --hard 2>/dev/null || true
    if wp plugin is-installed weact-core 2>/dev/null; then
        wp plugin is-active weact-core 2>/dev/null || wp plugin activate weact-core
        wp eval '\''global $wpdb;
            if (wp_get_environment_type() !== "staging" || $wpdb->prefix !== "weactnew_") {
                throw new RuntimeException("WEACT stage migration scope mismatch");
            }
            if (get_option("weact_schema_version") !== Weact\Schema::VERSION) {
                Weact\Schema::install($wpdb, getenv("WEACT_SCHEMA_PATH"));
            }'\''
    else
        echo "weact-core plugin not installed yet - waiting for plugin bootstrap"
    fi
    if wp theme is-installed weact 2>/dev/null; then
        wp theme is-active weact 2>/dev/null || wp theme activate weact
    else
        echo "weact theme not installed yet - waiting for theme bootstrap"
    fi
'

$COMPOSE exec -T wordpress sh -c \
    'mkdir -p wp-content/uploads && chown www-data:www-data wp-content/uploads' 2>/dev/null || true

echo "up: http://localhost:$(read_env WEBPORT .env.runtime) (admin user in .env.runtime), stage DB + stage S3 bucket (prefix weact-new/)"
