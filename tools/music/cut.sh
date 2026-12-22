#!/bin/sh
# Cuts a finished recording so that it loops, and brings it to the level of its mood.
#
#   tools/music/cut.sh song.wav calm START LOOP LAP LUFS
#
# START: second of the song at which the loop begins, on a beat.
# LOOP:  length of the loop in seconds, a whole number of bars.
# LAP:   seconds after the loop that blend into its beginning. The song has to go on that long.
# LUFS:  loudness: calm -21, frost -24, fight -17, warm -19.
# Put the same loop and lap into src/music.js.
set -e
out="$(dirname "$0")/../../public/music/$2.mp3"
length=$(echo "$4 + $5" | bc -l)
measured=$(ffmpeg -nostats -hide_banner -ss "$3" -t "$length" -i "$1" -af ebur128 -f null - 2>&1 | sed -n 's/^ *I: *\(-[0-9.]*\) LUFS.*/\1/p' | tail -1)
gain=$(echo "$6 - ($measured)" | bc -l)
ffmpeg -v error -y -ss "$3" -t "$length" -i "$1" -af "volume=${gain}dB" -b:a 160k "$out"
echo "$out: was $measured LUFS, changed by $gain dB"
