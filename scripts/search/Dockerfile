# Temporary independent SELECT/dry-run tool only. No production image changes.
FROM wordpress@sha256:6fcaca608dd4c2acb910e32cf415d96dddbd52de7b53a4eae16287f52b933309
RUN docker-php-ext-install pdo_mysql
USER 33:33
WORKDIR /workspace
# Caller binds the repository read-only at /workspace and supplies env privately.
ENTRYPOINT ["php"]
CMD ["/workspace/scripts/search/contents-source-dry-run.php"]
