# WEACT Next Stage tag deployment

Pushing a `weact-next-*` tag rebuilds the Next CMS image on Docker environment 3 and updates Portainer stack 45 (`weact-next`). The job refuses tags whose commit is not an ancestor of `main`. It preserves the saved stack environment and verifies that the replacement container is healthy and the public readiness route responds.

Configure these repository Actions secrets in Forgejo:

- `PORTAINER_URL`
- `PORTAINER_ACCESS_TOKEN`

Create and push a release tag only after its commit is on `main`, for example:

```sh
git switch main
git pull --ff-only origin main
git tag weact-next-2026.10.12-demo
git push origin weact-next-2026.10.12-demo
```

Each tag builds an immutable image named `weact-next-next-cms-candidate:<tag>`. The preceding image remains available on the Stage Docker host for rollback by restoring its tag in the Portainer stack.
