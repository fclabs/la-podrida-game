# La Podrida — Deployment Runbook

> For the operator who runs the game as a Docker container. How the system is built and run: [`architecture.md`](./architecture.md) (§3 deployment view, §6 storage, §9 configuration).

The app ships as one Docker image that runs a single Node process and keeps all game data as plain files in a volume mounted at `/data`. There is no database and no other service.

Rules that apply to every step:

- **Run one container per data volume.** The file store has no locking beyond atomic file operations on one local filesystem (architecture §6.1). Do not start two containers on the same folder, and do not put `/data` on a network filesystem.
- **Secrets stay out of files, chat and logs.** `CRON_SECRET` is passed through the environment of the container and of the shell that triggers a manual cleanup, never committed and never printed.
- **Test games expire normally.** Smoke and benchmark runs leave games in the volume; the daily cleanup deletes them like any other game.

---

## 1. The image

`Dockerfile` builds the Next.js standalone server in two stages and runs it as the non-root user `node`:

| Setting | Value |
|---|---|
| Port | `3000` (`PORT`, listening on `0.0.0.0`) |
| `STORAGE_DRIVER` | `file` |
| `FILE_STORE_DIR` | `/data` (declared as a `VOLUME`, owned by `node`) |
| `NEXT_PUBLIC_BASE_PATH` | Build argument, empty by default. It is baked into the bundle, so it cannot be changed at run time. |

`.github/workflows/docker.yml` builds and pushes the image to GHCR on every push to `main`, on `v*` tags and on manual dispatch, with `NEXT_PUBLIC_BASE_PATH=/la-podrida`. Tags: `latest` (from `main`), the full commit SHA, and the version for `v*` tags.

To build another variant yourself, for example served at the root:

```sh
docker build -t la-podrida .                                          # served at /
docker build --build-arg NEXT_PUBLIC_BASE_PATH=/la-podrida -t la-podrida .   # served under /la-podrida
```

---

## 2. Run

1. Pick the image: `ghcr.io/<owner>/<repo>:<full commit SHA>` (pin a SHA rather than `latest`, so a rollback is a one-line change).
2. Generate `CRON_SECRET` (at least 32 hex characters):

   ```sh
   openssl rand -hex 32
   ```

3. Start the container with a persistent volume and the secret:

   ```sh
   docker volume create la-podrida-data
   docker run -d --name la-podrida --restart unless-stopped \
     -p 3000:3000 \
     -v la-podrida-data:/data \
     -e CRON_SECRET \
     ghcr.io/<owner>/<repo>:<tag>
   ```

   `-e CRON_SECRET` passes the value from your shell without writing it on the command line. Other optional variables: `RETENTION_DAYS` (default 365), `DEFAULT_RULES_PRESET`, `LOG_LEVEL` (architecture §9). If you use a bind mount instead of a named volume, the folder must be writable by the container's `node` user.

4. Put a reverse proxy with HTTPS in front of port 3000. With the published image the app answers under `/la-podrida` (for example `https://host/la-podrida/`). Requests outside the base path are not served.

Logs are JSON lines on stdout and stderr: `docker logs la-podrida`.

---

## 3. Daily cleanup

Cleanup runs automatically: the server deletes games older than `RETENTION_DAYS` once a day at 03:00 container local time (set `TZ` on the container to change the zone). It needs no `CRON_SECRET`. The timer lives in the server process, so run a single instance. Each run deletes at most 500 games and continues the next day (development guide §18).

To trigger it manually (needs `CRON_SECRET` set in the container; the route answers 401 while it is unset):

```sh
curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/la-podrida/api/cron/cleanup
```

`curl -f` makes a 401 or 500 fail visibly. The answer is `{ gamesDeleted, capReached, skippedMarkers }`.

---

## 4. Smoke check

After every deploy, play a whole game over HTTP against the deployment, from a checkout of this repository (`pnpm install --frozen-lockfile` first). It needs the same `CRON_SECRET` and the full base URL:

```sh
read -rs CRON_SECRET && export CRON_SECRET
pnpm smoke --base-url https://host/la-podrida
```

Expect exit 0 and one JSON line with `"passed":true`: presets, create, auth, move conflict, play to the end, resume, retry, no secret leaks, cleanup auth and a cleanup run. Exit 1 means a step failed (the line names it); exit 2 is a usage error. Then close the terminal or run `unset CRON_SECRET`.

Optionally measure move latency (the target is p95 under 500 ms, architecture §1.2):

```sh
pnpm bench-moves --base-url https://host/la-podrida --scenario warm
pnpm bench-moves --base-url https://host/la-podrida --scenario cold
```

Record the JSON lines in `architecture.md` §11 when you have them.

---

## 5. Update and rollback

- **Update:** pull the new tag, remove the container and run it again with the same volume (the data is not in the container):

  ```sh
  docker pull ghcr.io/<owner>/<repo>:<new tag>
  docker rm -f la-podrida
  docker run -d ... ghcr.io/<owner>/<repo>:<new tag>     # same options as section 2
  ```

  Then run the smoke check.

- **Rollback:** run the previous image tag the same way, against the same volume. Stored documents carry a `schemaVersion` and there are no migrations (architecture §6.4), so a rollback needs no data change. A game created by a newer engine version can answer 410 (`GameUnsupported`) on an older image.

**Rollback limit (card-play model).** `HandStateSchema` is a strict object and every hand records its completed tricks in the optional `HandState.playedTricks`. A build from before that field was introduced cannot parse a stored game that contains it, so rolling back across that release makes every game that completed a trick since the deploy unreadable (the games are not deleted; they load again once a build that knows the field is live). Rolling back to a build that already has `playedTricks` is safe.

**Release order (`plan-play-v3`).** Every AI seat stores the name of its strategy with the game, and a build without `plan-play-v3` cannot play a stored game that names it. The policy was therefore shipped in two releases, and a later policy should be too:

1. **First release:** the build registers `plan-play-v3` and seats no game with it. Rolling back from it is safe.
2. **Second release,** deployed only after the first one: new `argentina-fidepo` games seat `plan-play-v3`. Rolling back from it to the first release is safe, because that build can play the stored games (new games go back to `plan-play-v1`). Do not roll back further than the first release while games that name `plan-play-v3` are in the volume.

**Server load.** The AI's card search runs on the server's single thread: about 50 ms per card at p95, and about 250 ms at p95 (more than 600 ms at worst) for one human move in a 6-player game, measured on a 10-core Apple M1 Max ([`card-play-model.md`](./card-play-model.md) §4.6). A slower server takes proportionally longer, and concurrent games wait for each other. Check with `pnpm bench-moves` after deploying (§4).

- **Backup:** the volume holds every game, including its secret seed and every hand, as plain files. Back it up (snapshot the volume or copy the folder, preferably while the container is stopped) and restrict access to the volume and to its backups. Restoring is copying the folder back to the volume before starting the container.

---

## 6. Troubleshooting

| Symptom | Likely cause |
|---|---|
| Every API call answers 500 | Invalid environment (the log has a `ConfigError` line listing each variable), or `/data` is not writable by the `node` user. |
| Cleanup route answers 401 | `CRON_SECRET` is unset in the container, or the manual call sends another value. |
| Page loads but assets or API calls 404 | The proxy path does not match the `NEXT_PUBLIC_BASE_PATH` the image was built with (`/la-podrida` for the published image). |
| Moves take noticeably long, mostly with many players or several games at once | The AI search is CPU bound and runs one move at a time (§5). Give the container a faster core; more cores do not help a single process. |
| Games vanish after a restart | `/data` is not a volume, so the data lived in the container's writable layer. |
