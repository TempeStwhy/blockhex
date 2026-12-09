#!/bin/bash
# usage: tests/step_shots.sh <script-file-name> <nsteps> <out-prefix>
# one headless screenshot per playback step
cd /d/_mk/blockhex
enc=$(printf '%s' "$1" | od -An -tx1 | tr -d ' \n' | sed 's/\(..\)/%\1/g')
mkdir -p "shots/steps_$3"
for ((k = 0; k < $2; k++)); do
  bash tests/app.sh "auto=script&tab=block&name=$enc&step=$k" "shots/steps_$3/step_$(printf '%02d' $((k + 1))).png" > /dev/null
done
ls "shots/steps_$3" | wc -l
