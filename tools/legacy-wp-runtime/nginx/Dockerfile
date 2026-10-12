# weact-new nginx 배포 이미지 — Portainer가 git 리포에서 빌드한다.
FROM nginx@sha256:a8b39bd9cf0f83869a2162827a0caf6137ddf759d50a171451b335cecc87d236
# nginx 1.28-alpine
COPY default.conf /etc/nginx/conf.d/default.conf
# 공유 traefik_default 네트워크에서 `wordpress` 별칭은 다른 스택과
# 충돌하므로 고유 별칭 weact-new-php로 fastcgi 대상을 바꿔친다.
RUN sed -i 's/fastcgi_pass wordpress:9000/fastcgi_pass weact-new-php:9000/' /etc/nginx/conf.d/default.conf
