#!/usr/bin/env bash
# weact-new 커스텀 엔트리포인트
# 1) 이미지에 베이크된 코드(/opt/weact)를 wp-content로 동기화 — 볼륨에
#    남은 이전 배포본을 항상 새 이미지 내용으로 교체한다.
# 2) DB/설정 관련 env가 바뀐 경우에만 wp-config.php를 재생성한다
#    (공식 엔트리포인트는 기존 wp-config.php를 갱신하지 않고, 매번 지우면
#    인증 salt가 재발급돼 로그인 세션이 깨진다).
set -eu

sync_directory() {
	source_path="$1"
	target_path="$2"
	if [ ! -e "$source_path" ]; then
		return 0
	fi
	rm -rf "$target_path"
	mkdir -p "$(dirname "$target_path")"
	cp -a "$source_path" "$target_path"
}

# 베이크된 플러그인/테마만 개별 디렉터리 단위로 동기화한다.
# wp-content 전체를 덮으면 운영 중 관리자가 설치한 플러그인이 지워진다.
for src in /opt/weact/plugins/*/; do
	[ -d "$src" ] || continue
	sync_directory "${src%/}" "/var/www/html/wp-content/plugins/$(basename "$src")"
done
for src in /opt/weact/themes/*/; do
	[ -d "$src" ] || continue
	sync_directory "${src%/}" "/var/www/html/wp-content/themes/$(basename "$src")"
done

config_fingerprint="$({
	printf '%s\0' \
		"${WORDPRESS_DB_HOST:-}" \
		"${WORDPRESS_DB_USER:-}" \
		"${WORDPRESS_DB_PASSWORD:-}" \
		"${WORDPRESS_DB_NAME:-}" \
		"${WORDPRESS_TABLE_PREFIX:-}" \
		"${WORDPRESS_DEBUG:-}" \
		"${WORDPRESS_CONFIG_EXTRA:-}" \
		"${WP_URL:-}" \
		"${WP_ENVIRONMENT_TYPE:-}"
} | sha256sum | cut -d ' ' -f 1)"
fingerprint_path=/var/www/html/.weact-wp-config.env.sha256
stored_fingerprint="$(sed -n '1p' "$fingerprint_path" 2>/dev/null || true)"

if [ "$stored_fingerprint" != "$config_fingerprint" ]; then
	rm -f /var/www/html/wp-config.php
	printf '%s\n' "$config_fingerprint" > "$fingerprint_path"
fi

exec /usr/local/bin/docker-entrypoint.sh "$@"
