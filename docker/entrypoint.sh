#!/bin/sh
# Hosts such as Render and Fly mount the data disk owned by root. Give it to the user node,
# then run TellOffice as node, never as root.
set -e
if [ "$(id -u)" = 0 ]; then
  mkdir -p "$TELLOFFICE_DATA"
  [ "$(stat -c %U "$TELLOFFICE_DATA")" = node ] || chown -R node:node "$TELLOFFICE_DATA"
  exec setpriv --reuid=node --regid=node --init-groups "$@"
fi
exec "$@"
