#!/usr/bin/env bash
# Re-render the product films in assets/video from the REAL product cut-out photos.
# Needs: Node, ffmpeg, Google Chrome. First run: npm install (in this folder).
# ENCODE_ONLY=1 bash build.sh reuses the frames already rendered in tools/film/frames.
# Shots (photo, size, camera move) are set in shots.json.
set -e
cd "$(dirname "$0")"
OUT=../../assets/video; FR=frames; mkdir -p "$OUT"
BG=0xe6e6e6 # studio backdrop: same as BACKDROP in photo-film.html and --studio in css/light.css
# browsers assume BT.709 for HD video: convert and tag, or the backdrop shifts colour against the page
CM="out_color_matrix=bt709:out_range=tv"; TAGS=(-pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv)
declare -A NAME=([nvg]=helmet-nvg [helmet]=helmet-high-cut [carrier]=plate-carrier [jacket]=concealable-jacket [smart]=smart-shield [shield]=ballistic-shield)

film() { # one product film, product centred
  local s=$1 n=${NAME[$1]}
  [ -n "$ENCODE_ONLY" ] || node photo-film.js "$s" 7 "$FR/$s" 30 1920 1080
  ffmpeg -v error -y -framerate 30 -i "$FR/$s/f%04d.jpg" -vf "fade=t=in:st=0:d=0.5:color=$BG,fade=t=out:st=6.5:d=0.5:color=$BG,scale=1280:720:flags=lanczos+accurate_rnd+full_chroma_int:$CM,format=yuv420p" -c:v libx264 -preset slow -crf 21 "${TAGS[@]}" -movflags +faststart -an "$OUT/$n.mp4"
  ffmpeg -v error -y -i "$FR/$s/f0150.jpg" -vf "scale=1280:720:flags=lanczos" -q:v 3 "$OUT/$n.jpg"
}
hero() { [ -n "$ENCODE_ONLY" ] || node photo-film.js "$1" 7 "$FR/hero-$1" 30 1920 1080 0 0.21; } # product on the right, text goes on the left

# three jobs at a time
jobs_max=3; pids=()
run() { while [ "$(jobs -rp | wc -l)" -ge $jobs_max ]; do sleep 0.3; done; "$@" & pids+=($!); }
for s in "${!NAME[@]}"; do run film "$s"; done
for s in nvg carrier smart jacket shield; do run hero "$s"; done
for p in "${pids[@]}"; do wait "$p"; done

# hero reel: helmet+NVG > carrier > smart shield > concealable jacket > ballistic shield (1 s crossfades)
IN=(); for s in nvg carrier smart jacket shield; do IN+=(-framerate 30 -i "$FR/hero-$s/f%04d.jpg"); done
ffmpeg -v error -y "${IN[@]}" \
  -filter_complex "[0][1]xfade=transition=fade:duration=1:offset=6[a];[a][2]xfade=transition=fade:duration=1:offset=12[b];[b][3]xfade=transition=fade:duration=1:offset=18[c];[c][4]xfade=transition=fade:duration=1:offset=24,fade=t=in:st=0:d=0.5:color=$BG,fade=t=out:st=30.3:d=0.7:color=$BG,scale=1920:1080:$CM,format=yuv420p[v]" \
  -map "[v]" -c:v libx264 -preset slow -crf 22 "${TAGS[@]}" -movflags +faststart -an "$OUT/hero-reel.mp4"
ffmpeg -v error -y -i "$OUT/hero-reel.mp4" -ss 3.5 -frames:v 1 -q:v 3 "$OUT/hero-reel.jpg"
echo "Films written to assets/video. Delete tools/film/frames when done."
