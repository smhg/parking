#!/bin/sh
# Usage: dev/shot.sh "<page>?<query>" out.png [width] [height]
#   dev/shot.sh "dev/preview.html?theme=city" dev/shots/city.png 1400 1700
# Headless screenshot with the installed google-chrome (nothing gets installed).
DIR=$(cd "$(dirname "$0")/.." && pwd)
W=${3:-1280}; H=${4:-900}
google-chrome --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
  --allow-file-access-from-files --autoplay-policy=no-user-gesture-required \
  --user-data-dir="$(mktemp -d)" --screenshot="$2" --window-size="$W,$H" \
  --virtual-time-budget=3000 "file://$DIR/$1" >/dev/null 2>&1
echo "$2"
