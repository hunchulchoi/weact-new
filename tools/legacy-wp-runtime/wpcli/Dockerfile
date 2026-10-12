# weact-new wpcli 배포 이미지 — 운영용 WP-CLI (설치/점검 1회성 명령).
FROM wordpress@sha256:b99fac444f68b8d41b23c6496c7c036082d86a2f6a2b669217d0987a06ef775f
# wp-cli 2.12.0 php8.2
COPY db /workspace/db
COPY contracts /workspace/contracts
COPY scripts /workspace/scripts
COPY fixtures /workspace/fixtures
COPY collection/cms-pages.json collection/cms-posts.json /workspace/collection/
