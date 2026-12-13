#!/usr/bin/env bash
# Dokploy builds :latest. A Swarm rollback can resolve that tag to the failed build
# if the old task has already stopped. Keep two local aliases, sharing the same layers.
set -euo pipefail
service=${1:?Dokploy service name required}
[[ "$service" =~ ^squadzr-api-[a-z0-9]+$ ]]
verified=squadzr-api:verified
previous=squadzr-api:previous
state=$(docker service inspect "$service" -f '{{if .UpdateStatus}}{{.UpdateStatus.State}}{{else}}new{{end}}')

case "$state" in
  new|completed)
    id=$(docker ps -q --filter "label=com.docker.swarm.service.name=$service" --filter health=healthy)
    [[ -n "$id" && "$id" != *$'\n'* ]] || exit 0
    image=$(docker inspect "$id" -f '{{.Image}}')
    current=$(docker image inspect "$verified" -f '{{.Id}}' 2>/dev/null || true)
    [[ "$image" != "$current" ]] || exit 0
    if [[ -n "$current" ]]; then
      docker tag "$current" "$previous"
    fi
    docker tag "$image" "$verified"
    ;;
  rollback_completed|rollback_paused)
    docker image inspect "$verified" >/dev/null
    # Pin the service to the known good image, including on the next host reboot.
    docker service update --image "$verified" --no-resolve-image --detach=false \
      --update-failure-action pause "$service"
    ;;
esac
