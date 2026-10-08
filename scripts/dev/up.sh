#!/usr/bin/env bash
# WK158999-2: one-command bring-up of the local WordPress+MariaDB+Nginx+MinIO
# stack. Generates .env.local (git-ignored) on first run, starts services,
# initialises private buckets, installs WordPress, and activates the
# weact-core plugin / weact theme once Codex provides them. Idempotent.
set -euo pipefail
cd "$(dirname "$0")/../.."

COMPOSE="docker compose --env-file .env.local -f compose.yaml"

if [ ! -f .env.local ]; then
    umask 077
    {
        echo "# weact local dev — generated $(date -u '+%Y-%m-%dT%H:%M:%SZ'), git-ignored"
        echo "MARIADB_USER=weact_wp"
        echo "MARIADB_PASSWORD=$(openssl rand -hex 24)"
        echo "MINIO_ROOT_USER=weact-minio-root"
        echo "MINIO_ROOT_PASSWORD=$(openssl rand -hex 24)"
        echo "MINIO_APP_ACCESS_KEY=weact-app"
        echo "MINIO_APP_SECRET_KEY=$(openssl rand -hex 24)"
        echo "WP_ADMIN_USER=weact-admin"
        echo "WP_ADMIN_PASSWORD=$(openssl rand -hex 16)"
        echo "WP_ADMIN_EMAIL=dev@localhost.invalid"
        echo "S3_BUCKET_STAGING=weact-staging"
        echo "S3_BUCKET_ORIGINALS=weact-originals"
        echo "S3_BUCKET_DERIVATIVES=weact-derivatives"
        echo "WEACT_HTTP_PORT=18080"
        echo "WEACT_S3_PORT=19000"
        echo "WEACT_S3_CONSOLE_PORT=19001"
    } > .env.local
    echo "created .env.local (git-ignored; values are never printed)"
fi

set -a
. ./.env.local
set +a

mkdir -p wp-content/plugins/weact-core wp-content/themes/weact

echo "starting db/wordpress/nginx/minio ..."
$COMPOSE up -d --wait db wordpress nginx minio

echo "initialising private buckets and app access key ..."
$COMPOSE run --rm -T minio-init

echo "installing WordPress if needed ..."
$COMPOSE run --rm -T --entrypoint sh wpcli -c '
    if ! wp core is-installed 2>/dev/null; then
        wp core install --url="http://localhost:${WEACT_HTTP_PORT}" --title="WEACT local" \
            --admin_user="$WP_ADMIN_USER" --admin_password="$WP_ADMIN_PASSWORD" \
            --admin_email="$WP_ADMIN_EMAIL" --skip-email
    fi
    wp rewrite structure '/%postname%/' --hard 2>/dev/null || true
    if wp plugin is-installed weact-core 2>/dev/null; then
        wp plugin is-active weact-core 2>/dev/null || wp plugin activate weact-core
    else
        echo "weact-core plugin not installed yet - waiting for plugin bootstrap"
    fi
    if wp theme is-installed weact 2>/dev/null; then
        wp theme is-active weact 2>/dev/null || wp theme activate weact
    else
        echo "weact theme not installed yet - waiting for theme bootstrap"
    fi
'

echo "up: http://localhost:${WEACT_HTTP_PORT} (admin user in .env.local), MinIO API http://127.0.0.1:${WEACT_S3_PORT}, console http://127.0.0.1:${WEACT_S3_CONSOLE_PORT}"
