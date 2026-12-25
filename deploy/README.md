# Putting ARCHLOOM on one live server

Nothing here runs by itself. Every step below that touches a real server, a paid service or a real key needs the owner's
approval first. The plan, costs and open decisions are in the release plan document.

One Linux server runs everything. Caddy is the only program reachable from the internet; it holds the https certificate and
passes each path to its service on the server itself. Postgres, Kafka and Redis run in Docker and are reachable only from
the server.

| Path | Goes to |
|---|---|
| `/api/projects/<id>/canvas`, `/board`, `/diagram` | Diagram Service, `127.0.0.1:3003` |
| `/api/projects…` (the rest) | Project Service, `[::1]:3001` |
| `/api/v1/projects/<id>/tutor/…` | tutor-service, `127.0.0.1:3004` |
| everything else | web app, `localhost:3000` |

`node tools/dev-archloom.cjs --live` starts the release. It is the local launcher with the same checks of databases, roles,
grants and topics, and these rules on top. It refuses to start unless all of them hold:

- Clerk production keys (`pk_live_`, `sk_live_`) and the same public https address in every service.
- A daily AI limit per person (`TUTOR_DAILY_LIMIT`), counted in Redis. Small AI requests (icons, pictures, voice) get ten
  times that number. When Redis is down, AI requests are refused rather than left uncounted.
- A finished build made for that same address (`deploy/build.sh`).

The names `local-development` and `_dev` stay in the settings, roles and stored rows: every guard and grant uses them, and a
rename would need a database migration.

## First time

Server: Ubuntu 24.04, 4 GB memory or more plus 4 GB swap (the web build needs it), ports 22, 80 and 443 open only. Point the
domain at the server first. Install Node 22, Docker with the compose plugin, and Caddy from their official packages.

```bash
sudo useradd --create-home --shell /bin/bash archloom && sudo usermod -aG docker archloom
sudo install -d -o archloom -g archloom -m 700 /srv/archloom /srv/archloom-backups
```

As `archloom`, with the code checked out in `/srv/archloom`:

```bash
npm ci
node deploy/make-env.mjs https://app.example.com   # new passwords and signing keys; then fill in every FILL_IN
deploy/build.sh
export COMPOSE_PROJECT_NAME=archloom COMPOSE_FILE=compose.yaml:deploy/compose.live.yaml
deploy/setup-data.sh                                # databases, roles, tables, topics; once only
```

As an administrator:

```bash
sudo cp deploy/archloom.service deploy/archloom-backup.service deploy/archloom-backup.timer /etc/systemd/system/
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
sudo systemctl edit caddy        # add:  [Service]  Environment=ARCHLOOM_DOMAIN=app.example.com
sudo systemctl daemon-reload
sudo systemctl enable --now archloom archloom-backup.timer
sudo systemctl restart caddy
```

Then sign in, make a project, draw, reload, delete it, and run one backup: `sudo systemctl start archloom-backup`.

## A new version

The app is down while it builds, a few minutes.

```bash
sudo systemctl start archloom-backup && sudo systemctl stop archloom
# as archloom: git pull, npm ci, new database migrations if the release notes name any, deploy/build.sh
sudo systemctl start archloom
```

To go back, check out the version before and build again. A database migration is not undone by this.

## Looking after it

- State and log: `systemctl status archloom`, `journalctl -u archloom -f`. One service stopping restarts them all after 10 s.
- Backups: every night at 03:00 India time into `/srv/archloom-backups`, kept 14 days. They are on the server's own disk, so
  also turn on the provider's automatic snapshots.
- Restore one database into a new, empty one and look at it before replacing anything:

```bash
docker exec archloom-postgres-1 createdb -U archloom_local restored
docker exec -i archloom-postgres-1 pg_restore --exit-on-error -U archloom_local -d restored < /srv/archloom-backups/<time>/archloom_diagrams.dump
```

## Not covered yet

- Email: the live release records invitations and sends none. A shared project still appears in the other person's list.
- One server: if it is down, ARCHLOOM is down.
