# WEACT Next Git deployment

Portainer manages `weact-next-git` on Docker environment 3 from this repository and
`compose.candidate.yaml`. It builds `apps/cms/Dockerfile` directly from Git.
The Forgejo Actions build/deploy workflow and its dedicated runner stack are retired.

Runtime credentials remain in the Portainer stack Environment. Never commit them.
The login page shows one-click demo login only when both
`WEACT_CMS_DEMO_LOGIN_ID` and `WEACT_CMS_DEMO_LOGIN_PASSWORD` are configured.
The demo identity can create and edit its own drafts for rescue stories, animal
updates, press, notices, and reports. It cannot publish or delete content, and
its password stays in Portainer and is never sent to the browser. The shared
Stage database remains globally read-only to CMS writes; no database reset is
provided. The demo identity can also edit existing popup, schedule, and owned
animal records; creating new records in those three sections is disabled.
Git polling checks `refs/heads/main` every five minutes. Work on and push changes
to `main` to deploy; verify `/api/health/ready` and container health after deployment.

For a pinned release or rollback, set the Portainer repository reference to a full
`refs/tags/weact-next-*` ref, then use Pull and redeploy. Tags must contain
`compose.candidate.yaml`; older tags made before the Git migration do not.
