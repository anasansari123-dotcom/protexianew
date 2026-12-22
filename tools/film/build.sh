#!/usr/bin/env bash
# Re-render the product films in assets/video from the REAL product cut-out photos.
# Needs: Node, ffmpeg, Google Chrome. First run: npm install (in this folder).
# Shots (photo, size, camera move) are set in shots.json.
set -e
cd "$(dirname "$0")"
OUT=../../assets/video; FR=frames; mkdir -p "$OUT"
G="eq=contrast=1.08:saturation=0.92:gamma=0.97,vignette=PI/4.4,noise=alls=4:allf=t"
declare -A NAME=([nvg]=helmet-nvg [helmet]=helmet-high-cut [carrier]=plate-carrier [jacket]=concealable-jacket [smart]=smart-shield [shield]=ballistic-shield)
for s in "${!NAME[@]}"; do
  node photo-film.js "$s" 7 "$FR/$s" 30 1920 1080
  n=${NAME[$s]}
  ffmpeg -v error -y -framerate 30 -i "$FR/$s/f%04d.jpg" -vf "$G,scale=1280:720:flags=lanczos,fade=t=in:st=0:d=0.6,fade=t=out:st=6.4:d=0.6" -c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -movflags +faststart -an "$OUT/$n.mp4"
  ffmpeg -v error -y -i "$FR/$s/f0150.jpg" -vf "$G,scale=1280:720" -q:v 4 "$OUT/$n.jpg"
done
# hero reel: helmet+NVG > carrier > smart shield > concealable jacket > ballistic shield (1 s crossfades)
ffmpeg -v error -y -framerate 30 -i $FR/nvg/f%04d.jpg -framerate 30 -i $FR/carrier/f%04d.jpg -framerate 30 -i $FR/smart/f%04d.jpg -framerate 30 -i $FR/jacket/f%04d.jpg -framerate 30 -i $FR/shield/f%04d.jpg \
  -filter_complex "[0][1]xfade=transition=fade:duration=1:offset=6[a];[a][2]xfade=transition=fade:duration=1:offset=12[b];[b][3]xfade=transition=fade:duration=1:offset=18[c];[c][4]xfade=transition=fade:duration=1:offset=24,$G,fade=t=in:st=0:d=0.8,fade=t=out:st=30:d=1[v]" \
  -map "[v]" -c:v libx264 -preset slow -crf 25 -pix_fmt yuv420p -movflags +faststart -an "$OUT/hero-reel.mp4"
ffmpeg -v error -y -i "$OUT/hero-reel.mp4" -ss 3.5 -frames:v 1 -q:v 4 "$OUT/hero-reel.jpg"
echo "Films written to assets/video. Delete tools/film/frames when done."
