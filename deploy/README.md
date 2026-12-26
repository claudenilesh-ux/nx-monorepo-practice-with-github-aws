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

`--trial` is the same release with Clerk **development** keys (`pk_test_`, `sk_test_`), see "Trial on a free address".

## First time

Server on AWS: Lightsail, Mumbai (`ap-south-1`), Ubuntu 24.04, 8 GB plan, with a static IP and automatic snapshots. Its
firewall: 80 and 443 open to everyone, 22 only from your own address. Give it `deploy/first-boot.sh` as the launch script: it
installs Node 22, Docker, Caddy and swap, makes the `archloom` user and fetches the code. Point the web address at the static IP.

As `archloom` (`sudo -iu archloom`), in `/srv/archloom`:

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

## Trial on a free address

Clerk gives production keys only to a domain you own. Until there is one, run a small trial on a free name such as
`archloom.duckdns.org`: make the name on duckdns.org, type the static IP beside it, and use it wherever this guide says
`app.example.com`. Caddy gets the https certificate the same way. Then:

- Make a **separate** Clerk application for the trial and use its development keys. Never use the one for local work.
- In that application turn **test mode off**. While it is on, anyone can sign in with a `+clerk_test` email and a public code.
- Clerk allows at most 100 users there, and its sessions are less strict. Do not put anything private in a trial.
- `sudo systemctl edit archloom`, add `[Service]` and `Environment=ARCHLOOM_STAGE=trial`.

Moving to an own domain later keeps every project's data on the server, but Clerk's production application starts with no users,
and each project belongs to a Clerk user id. People sign up again, and their trial projects do not follow them by themselves.

```bash
# as archloom, with the service stopped
sed -i 's#https://archloom.duckdns.org#https://app.example.com#' apps/*/.env.local   # then put in the live Clerk keys
deploy/build.sh
```

Then remove `ARCHLOOM_STAGE=trial`, change `ARCHLOOM_DOMAIN` for Caddy, and restart both.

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
