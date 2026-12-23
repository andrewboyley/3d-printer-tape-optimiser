"""Exact (or bounded) MIQP on the coarse dictionaries with SCIP.

min sum(w) + c'x,  w_i >= r_i^2,  r = t + B x,  x integer in [0, 4], sum x <= 25, layers <= 4.
The problem is scaled by 100 in length so that SCIP's absolute tolerances do not matter.

uv run --with pyscipopt --with numpy --with scipy exact.py <shard> <shards> <dir> <seconds> <files...>
"""

import json
import sys
import time

import numpy as np
from pyscipopt import Model, quicksum

from common import MAX_LAYERS, MAX_STRIPS, load, objective

SCALE = 100.0


def solve(t, B, c, L, seconds, start=None):
    m = Model()
    m.hideOutput()
    m.setParam("limits/time", seconds)
    n = B.shape[1]
    x = [m.addVar(vtype="I", lb=0, ub=MAX_LAYERS) for _ in range(n)]
    r = [m.addVar(lb=None, ub=None) for _ in t]
    w = [m.addVar(lb=0) for _ in t]
    for i in range(len(t)):
        m.addCons(r[i] == SCALE * t[i] + quicksum(SCALE * B[i, j] * x[j] for j in range(n)))
        m.addCons(w[i] >= r[i] * r[i])
    L = L.tocsr()
    for cell in range(L.shape[0]):
        columns = L.indices[L.indptr[cell] : L.indptr[cell + 1]]
        if len(columns):
            m.addCons(quicksum(x[j] for j in columns) <= MAX_LAYERS)
    m.addCons(quicksum(x) <= MAX_STRIPS)
    m.setObjective(quicksum(w) + quicksum(SCALE**2 * c[j] * x[j] for j in range(n)))
    if start is not None:
        solution = m.createSol()
        residual = SCALE * (t + B @ start)
        for j in range(n):
            m.setSolVal(solution, x[j], round(start[j]))
        for i in range(len(t)):
            m.setSolVal(solution, r[i], residual[i])
            m.setSolVal(solution, w[i], residual[i] ** 2)
        m.addSol(solution)
    m.optimize()
    best = np.array([round(m.getSolVal(m.getBestSol(), v)) for v in x]) if m.getNSols() else None
    return m, best


if __name__ == "__main__":
    shard, shards, out, seconds, *files = sys.argv[1:]
    for path in files[int(shard) :: int(shards)]:
        start = time.time()
        d, t, B, c, L = load(path)
        m, x = solve(t, B, c, L, float(seconds))
        row = dict(
            file=path.split("/")[-1],
            candidates=B.shape[1],
            points=len(t),
            status=m.getStatus(),
            bound=m.getDualbound() / SCALE**2,
            incumbent=None if x is None else objective(t, B, c, x),
            strips=None if x is None else [int(j) for j in np.repeat(np.arange(len(x)), x)],
            nodes=m.getNNodes(),
            seconds=time.time() - start,
        )
        with open(f"{out}/exact{shard}.jsonl", "a") as f:
            f.write(json.dumps(row) + "\n")
