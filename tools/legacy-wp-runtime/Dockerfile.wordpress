# weact-new 배포 이미지 — Portainer가 git 리포에서 빌드한다.
# 로컬 개발은 compose.yaml(바인드 마운트)을 사용; 이 파일은 배포 전용.
FROM wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309
# wordpress 7.1.3 php8.2-fpm

# Independent SELECT-only search tools use PDO, without WordPress bootstrap.
# Match the already-qualified isolated source tool; configuration remains runtime-only.
RUN docker-php-ext-install pdo_mysql

# Official free Relevanssi, pinned independently of mutable plugin update feeds.
# The installer verifies archive paths/types before extraction; runtime sync copies it to wp-content.
# Keep this layer independent of application, schema, theme and PHP settings edits.
COPY scripts/dev/install-relevanssi.php /workspace/scripts/dev/install-relevanssi.php
RUN curl -fsS --proto '=https' --tlsv1.2 --connect-timeout 10 --max-time 60 \
      https://downloads.wordpress.org/plugin/relevanssi.4.28.4.zip -o /tmp/relevanssi.zip \
    && echo '44a042ee2c255fc5a1eb2a9793643147e528b4400e0b0949a58ef772f2eddff5  /tmp/relevanssi.zip' | sha256sum -c - \
    && php /workspace/scripts/dev/install-relevanssi.php /tmp/relevanssi.zip /opt/weact/plugins/relevanssi \
    && rm /tmp/relevanssi.zip

# PHP 업로드/메모리 한도 (로컬 compose와 같은 파일 공용)
COPY docker/php/uploads.ini /usr/local/etc/php/conf.d/weact-uploads.ini

# 소스를 /opt에 베이크 — 커스텀 entrypoint가 컨테이너 시작 시 wp-content로 동기화.
# (볼륨 위에 직접 COPY하면 볼륨에 남은 구버전이 덮이지 않는 함정이 있다)
COPY wp-content/plugins/weact-core /opt/weact/plugins/weact-core
COPY wp-content/themes/weact /opt/weact/themes/weact

# 플러그인·관리 스크립트가 참조하는 /workspace 자료 (WEACT_SCHEMA_PATH 등)
COPY db /workspace/db
COPY contracts /workspace/contracts
COPY scripts /workspace/scripts
COPY fixtures /workspace/fixtures
COPY collection/cms-pages.json collection/cms-posts.json /workspace/collection/

COPY docker/wordpress/entrypoint.sh /usr/local/bin/weact-entrypoint.sh
RUN chmod +x /usr/local/bin/weact-entrypoint.sh

ENTRYPOINT ["/usr/local/bin/weact-entrypoint.sh"]
CMD ["php-fpm"]
