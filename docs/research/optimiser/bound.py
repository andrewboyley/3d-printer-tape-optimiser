"""Lower bound from the continuous relaxation (x >= 0 real, layer and count limits kept).

Solved by column generation; the reported bound is the dual value, which is valid for the integer
problem however accurate the solver was:
    t'u - |u|^2/4 - 4 sum(lambda) - 25 mu,   with c + B'u + L'lambda + mu >= 0 and sum(u) = 0.

uv run --with clarabel --with numpy --with scipy bound.py <shard> <shards> <dir> <files...>
"""

import json
import sys
import time

import clarabel
import numpy as np
from scipy import sparse
from scipy.optimize import linprog

from common import MAX_LAYERS, MAX_STRIPS, load


def solve(t, B, c, L, columns):
    m, k = len(t), len(columns)
    used = np.flatnonzero(np.asarray(L[:, columns].sum(axis=1)).ravel())
    # variables (x, r)
    P = sparse.block_diag([sparse.csc_matrix((k, k)), 2 * sparse.eye(m)]).tocsc()
    q = np.concatenate([c[columns], np.zeros(m)])
    A = sparse.vstack(
        [
            sparse.hstack([-sparse.csc_matrix(B[:, columns]), sparse.eye(m)]),
            sparse.hstack([-sparse.eye(k), sparse.csc_matrix((k, m))]),
            sparse.hstack([L[used][:, columns], sparse.csc_matrix((len(used), m))]),
            sparse.hstack([sparse.csc_matrix(np.ones((1, k))), sparse.csc_matrix((1, m))]),
        ]
    ).tocsc()
    b = np.concatenate([t, np.zeros(k), np.full(len(used), MAX_LAYERS), [MAX_STRIPS]])
    cones = [clarabel.ZeroConeT(m), clarabel.NonnegativeConeT(len(b) - m)]
    settings = clarabel.DefaultSettings()
    settings.verbose = False
    s = clarabel.DefaultSolver(P, q, A, b, cones, settings).solve()
    z = np.array(s.x)
    lam = np.zeros(L.shape[0])
    lam[used] = np.maximum(np.array(s.z)[m + k : -1], 0)
    return z[:k], z[k:], lam, max(s.z[-1], 0)


def peak_bound(t, B, L):
    """Lower bound on the peak to peak of any plan: the relaxation with max - min as objective (LP)."""
    m = len(t)
    columns = list(np.argsort(B.T @ t)[:300])
    best = 0.0
    for _ in range(300):
        k = len(columns)
        used = np.flatnonzero(np.asarray(L[:, columns].sum(axis=1)).ravel())
        one, zero = np.ones((m, 1)), np.zeros((m, 1))
        Bk = B[:, columns]
        A = sparse.vstack(
            [
                sparse.csc_matrix(np.hstack([Bk, -one, zero])),
                sparse.csc_matrix(np.hstack([-Bk, zero, one])),
                sparse.hstack([L[used][:, columns], sparse.csc_matrix((len(used), 2))]),
                sparse.csc_matrix(np.hstack([np.ones((1, k)), [[0, 0]]])),
            ]
        ).tocsc()
        b = np.concatenate([-t, t, np.full(len(used), MAX_LAYERS), [MAX_STRIPS]])
        q = np.concatenate([np.zeros(k), [1, -1]])
        result = linprog(q, A_ub=A, b_ub=b, bounds=[(0, None)] * k + [(None, None)] * 2, method="highs")
        y = np.maximum(-result.ineqlin.marginals, 0)
        a, z = y[:m] / y[:m].sum(), y[m : 2 * m] / y[m : 2 * m].sum()
        lam = np.zeros(L.shape[0])
        lam[used] = y[2 * m : -1]
        base = B.T @ (a - z) + L.T @ lam
        need = max(0.0, -base.min())
        best = max(best, float(t @ (a - z) - MAX_LAYERS * lam.sum() - MAX_STRIPS * need))
        if result.fun - best <= 1e-3 * result.fun:
            break
        price = base + y[-1]
        have = set(columns)
        new = [j for j in np.argsort(price)[:600] if price[j] < -1e-10 and j not in have][:200]
        if not new:
            break
        columns += new
    return best, float(result.fun)


def relax(t, B, c, L, tolerance=1e-6):
    columns = list(np.argsort(B.T @ t * 2 + c)[:200])
    best = -np.inf
    for iteration in range(300):
        x, r, lam, mu = solve(t, B, c, L, columns)
        primal = float(r @ r + c[columns] @ x)
        u = 2 * (r - r.mean())
        base = c + B.T @ u + L.T @ lam
        need = max(0.0, -base.min())
        dual = float(t @ u - u @ u / 4 - MAX_LAYERS * lam.sum() - MAX_STRIPS * need)
        best = max(best, dual)
        if primal - best <= tolerance * max(1, abs(primal)) * 1e2 or primal - best <= 1e-3 * primal:
            break
        price = base + mu
        have = set(columns)
        new = [j for j in np.argsort(price)[:400] if price[j] < -1e-9 and j not in have][:150]
        if not new:
            break
        columns += new
    full = np.zeros(B.shape[1])
    full[columns] = np.maximum(x, 0)
    return best, primal, full, r, iteration


if __name__ == "__main__":
    shard, shards, out, *files = sys.argv[1:]
    for path in files[int(shard) :: int(shards)]:
        start = time.time()
        d, t, B, c, L = load(path)
        bound, primal, x, r, iterations = relax(t, B, c, L)
        layers = L @ x
        # Flattest possible regardless of tape and strip cost.
        free_bound = relax(t, B, 0 * c, L)[0]
        pv_bound, pv_primal = peak_bound(t, B, L)
        row = dict(
            file=path.split("/")[-1],
            bound=bound,
            primal=primal,
            free_rms_bound=float(np.sqrt(max(free_bound, 0) / len(t))),
            pv_bound=pv_bound,
            pv_primal=pv_primal,
            rms=float(np.sqrt(np.mean(r**2))),
            pv=float(np.ptp(r)),
            support=int((x > 1e-4).sum()),
            total=float(x.sum()),
            max_layers=float(layers.max()),
            iterations=iterations,
            seconds=time.time() - start,
        )
        with open(f"{out}/bound{shard}.jsonl", "a") as f:
            f.write(json.dumps(row) + "\n")
