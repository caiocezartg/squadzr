#!/usr/bin/env bash
# Called over SSH by scripts/rotate-edge-token.mjs. Never put the token in argv.
set -euo pipefail
cd /home/projects/squadzr
exec 9<.env
flock -w 30 9
service=$(sed -n 's/^API_SERVICE=//p' .env)
[[ "$service" =~ ^squadzr-api-[a-z0-9]+$ ]]
env_file=secrets/api.env
test -r "$env_file" && test -w secrets || exit 1
command -v setfacl >/dev/null
status=$(docker service inspect "$service" -f '{{if .UpdateStatus}}{{.UpdateStatus.State}}{{else}}new{{end}}')
[[ "$status" == completed || "$status" == new ]]
[[ $(docker image inspect "$service:latest" -f '{{.Id}}') == "$(docker image inspect squadzr-api:verified -f '{{.Id}}')" ]]

case "$1" in
  check) exit 0 ;;
  rotate)
    IFS= read -r token
    [[ "$token" =~ ^[a-zA-Z0-9_-]{48}$ ]] || exit 1
    ;;
  revert) token='' ;; # Emergency recovery only, disables the origin lock.
  *) exit 1 ;;
esac

restart_api() {
  docker service update --detach=false --force "$service" &&
    [[ $(docker service inspect "$service" -f '{{.UpdateStatus.State}}') == completed ]]
}

umask 077
tmp=$(mktemp -d secrets/.rotate.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
cp -p "$env_file" "$tmp/original"
sed '/^EDGE_AUTH_TOKEN=/d' "$env_file" >"$tmp/new"
if [[ -n "$token" ]]; then
  printf 'EDGE_AUTH_TOKEN=%s\n' "$token" >>"$tmp/new"
fi
setfacl -m u:1000:r-- "$tmp/new"
mv -f "$tmp/new" "$env_file"
if ! restart_api; then
  mv -f "$tmp/original" "$env_file"
  restart_api
  exit 1
fi
