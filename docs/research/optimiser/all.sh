#!/bin/sh
# Reproduces every measurement: sh docs/research/optimiser/all.sh [outDir]  (from the repo root)
# At most 6 processes at once, solver threads 1. Takes a few hours.
set -u
OUT=${1:-/tmp/opencode/optimiser}
D=docs/research/optimiser
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
PY="uv run -q --python 3.12 --with numpy --with scipy --with scikit-learn==1.10.0 --with clarabel==0.11.1 --with pyscipopt==6.3.0 --with highspy==1.16.1 --with ortools==9.15.6755 --with alns==7.0.0 --with simanneal==0.5.0"
L0="uv run -q --python 3.10 --with l0learn==0.4.3 --with numpy<2 --with scipy<1.14 --with clarabel"
ts() { node $D/run.ts "$@" 2>>"$OUT/errors.log"; }
sharded() { for i in 0 1 2 3 4 5; do "$@" $i 6 & done; wait; }
mkdir -p "$OUT/prob" "$OUT/bounds" "$OUT/exact" "$OUT/ablate" "$OUT/timing" "$OUT/loop" "$OUT/pkg" "$OUT/short" "$OUT/long" "$OUT/main"
# Scripts append to their result files, so old ones have to go first.
rm -f "$OUT"/bounds/* "$OUT"/exact/* "$OUT"/ablate/* "$OUT"/timing/* "$OUT"/loop/* "$OUT"/pkg/* "$OUT"/long/* "$OUT"/main/robust* "$OUT/browser.out"
[ -n "${SKIP_MAIN:-}" ] || rm -f "$OUT"/main/*
[ -n "${SKIP_MAIN:-}" ] || seq 0 311 | xargs -P 6 -I{} sh -c "node $D/run.ts bench {} 312 $OUT/main 30 >/dev/null 2>>$OUT/errors.log"
[ -f "$OUT/prob/full-bowl-12-1.json" ] || ts export "$OUT/prob"

echo bounds
for i in 0 1 2 3 4 5; do (cd $D && timeout 3000 $PY bound.py $i 6 "$OUT/bounds" "$OUT"/prob/full-*.json) 2>>"$OUT/errors.log" & done; wait
echo exact
for i in 0 1 2 3 4 5; do (cd $D && timeout 3000 $PY exact.py $i 6 "$OUT/exact" 200 "$OUT"/prob/coarse*.json) 2>>"$OUT/errors.log" & done; wait
ts gap "$OUT/exact" >"$OUT/gap.out"
echo ablate
sharded ts ablate "$OUT/ablate"
echo packages
run_pkg() { # <runner> <method> <glob suffix>
	ls "$OUT"/prob/full-*-$3.json | (cd $D && xargs -P 6 -I{} timeout 400 $1 packages.py $2 "$OUT/pkg/$2.jsonl" {}) 2>>"$OUT/errors.log"
}
for m in greedy clarabel-round sklearn-omp simanneal alns; do run_pkg "$PY" $m "*"; done
for m in sklearn-lasso scip-full scip-short cpsat-short highs-l1 highs-peak; do run_pkg "$PY" $m 1; done
run_pkg "$L0" l0learn 1
(cd $D && for f in "$OUT"/prob/full-*-1.json; do $PY packages.py shortlist "$OUT/short/s" "$f"; done) 2>>"$OUT/errors.log"
echo long
seq 0 51 | xargs -P 6 -I{} sh -c "node $D/run.ts bench {} 52 $OUT/long 180 long >/dev/null 2>>$OUT/errors.log"
echo robust
sharded ts robust "$OUT/main"
echo loop
sharded ts loop "$OUT/loop"
echo calibrate
ts calibrate >"$OUT/calibrate.out"
echo timing, one process at a time
ts ablate "$OUT/timing" 0 1
if [ -n "${NPM_DIR:-}" ]; then
	for f in "$OUT"/short/s.*; do for s in highs yalps; do
		timeout 200 node $D/browser.mjs $s "$f" >>"$OUT/browser.out" 2>>"$OUT/errors.log"
	done; done
fi
echo done
