#!/usr/bin/env bash
# Prepares a new Ubuntu 24.04 server: Node 22, Docker, Caddy, swap, the archloom user and the code. Holds no secret, so it can
# be the server's launch script (it runs once, as root). It does not start ARCHLOOM: deploy/README.md goes on from here.
# Log on AWS: /var/log/cloud-init-output.log. Safe to run again.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
repo=https://github.com/claudenilesh-ux/nx-monorepo-practice-with-github-aws.git

apt-get update -q
apt-get install -yq ca-certificates curl git gnupg unattended-upgrades

# Each program from its maker's own package source, so security updates keep coming.
install -d -m 755 /etc/apt/keyrings
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor --yes -o /etc/apt/keyrings/docker.gpg
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/caddy.gpg
chmod 644 /etc/apt/keyrings/*.gpg
arch=$(dpkg --print-architecture)
cat > /etc/apt/sources.list.d/archloom.list <<LIST
deb [arch=$arch signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main
deb [arch=$arch signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu noble stable
deb [signed-by=/etc/apt/keyrings/caddy.gpg] https://dl.cloudsmith.io/public/caddy/stable/deb/debian any-version main
LIST
apt-get update -q
apt-get install -yq nodejs docker-ce docker-ce-cli containerd.io docker-compose-plugin caddy

# Room for the web build beside the running databases.
if [ ! -e /swapfile ]; then
  fallocate -l 4G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

id archloom > /dev/null 2>&1 || useradd --create-home --shell /bin/bash archloom
usermod -aG docker archloom
install -d -o archloom -g archloom -m 700 /srv/archloom /srv/archloom-backups
[ -d /srv/archloom/.git ] || runuser -u archloom -- git clone --branch dev "$repo" /srv/archloom
echo "Server ready: node $(node --version), $(docker --version), caddy $(caddy version)"
