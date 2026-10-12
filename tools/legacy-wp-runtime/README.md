# Legacy WordPress runtime archive (read-only)

Stage cutover 2026-10-12: canonical host is Next-only (`compose.deploy.yaml`).

This tree holds the retired WordPress image/build inputs and `wp-content` runtime.
Do not wire these paths back into `compose.yaml` / `compose.deploy.yaml`.
MariaDB volume `weact-new_wp_data` remains on Stage for rollback until a separate disposal issue.

