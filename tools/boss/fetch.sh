#!/bin/sh
# Copies the finished files of the project folder "final-boss" into the site. usage: sh tools/boss/fetch.sh [folder]
from=${1:-/mnt/project-files/final-boss}
to=$(dirname "$0")/../../public/boss
mkdir -p "$to/effects" "$to/characters" "$to/temple" "$to/audio"
for file in "$from"/characters/*.glb "$from"/characters/*.webp "$from"/characters/clips.json "$from"/effects/*.glb "$from"/temple/*.glb "$from"/temple/*.webp "$from"/temple/layout.json "$from"/audio/*.mp3 "$from"/audio/audio.json; do
  [ -f "$file" ] || continue
  part=$(basename "$(dirname "$file")")
  cmp -s "$file" "$to/$part/$(basename "$file")" || { cp "$file" "$to/$part/"; echo "$part/$(basename "$file")"; }
done
