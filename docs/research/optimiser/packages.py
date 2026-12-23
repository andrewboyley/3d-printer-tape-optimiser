"""Off-the-shelf solvers on the planner's problem: min |t + Bx|^2 + c'x, x integer, layer limits.

    uv run --python 3.12 --with numpy --with scipy --with scikit-learn --with clarabel \
        --with pyscipopt --with highspy --with ortools --with alns --with simanneal \
        packages.py <method> <out.jsonl> <problem.json>
    uv run --python 3.10 --with l0learn==0.4.3 --with 'numpy<2' --with 'scipy<1.14' \
        --with clarabel packages.py l0learn <out.jsonl> <problem.json>

Continuous answers are rounded by one shared rule (`rounded`), stated in the report.
Every solver has a time limit (LIMIT seconds).
"""

import json
import sys
import time

import numpy as np

from common import MAX_LAYERS, MAX_STRIPS, load, objective

LIMIT = 60.0


class Plans:
    """Feasibility and greedy construction over a set of allowed candidates."""

    def __init__(self, t, B, c, L):
        self.t, self.B, self.c, self.L = t, B, c, L.tocsc()
        self.norm = np.einsum("ij,ij->j", B, B)

    def layers(self, x):
        return self.L @ x

    def fits(self, x, j):
        cells = self.L.indices[self.L.indptr[j] : self.L.indptr[j + 1]]
        return x.sum() < MAX_STRIPS and np.all(self.layers(x)[cells] < MAX_LAYERS)

    def greedy(self, x, allowed=None, below=0.0):
        r = self.t + self.B @ x
        columns = np.arange(len(self.c)) if allowed is None else np.asarray(allowed)
        B = self.B if allowed is None else self.B[:, columns]
        while x.sum() < MAX_STRIPS:
            change = 2 * (r @ B) + self.norm[columns] + self.c[columns]
            full = (self.layers(x) >= MAX_LAYERS).astype(float)
            change[(self.L[:, columns].T @ full) > 0] = np.inf
            i = int(np.argmin(change))
            if change[i] >= below:
                break
            x[columns[i]] += 1
            r += self.B[:, columns[i]]
        return x

    def rounded(self, weights):
        """Take candidates by falling weight if they still help, then greedy over the support."""
        x = np.zeros(len(self.c))
        r = self.t.copy()
        support = np.flatnonzero(weights > 1e-6)
        for j in support[np.argsort(-weights[support])]:
            change = 2 * r @ self.B[:, j] + self.norm[j] + self.c[j]
            if change < 0 and self.fits(x, j):
                x[j] += 1
                r += self.B[:, j]
        return self.greedy(x, support) if len(support) else x


def relaxation(t, B, c, L):
    from bound import relax

    return relax(t, B, c, L)[2]


def sklearn_omp(p):
    """Orthogonal matching pursuit: signed real amplitudes, no layer limit. Best k of 1..25."""
    from sklearn.linear_model import orthogonal_mp

    scale = np.linalg.norm(p.B, axis=0)
    path = orthogonal_mp(p.B / scale, -p.t, n_nonzero_coefs=MAX_STRIPS, return_path=True)
    return best_rounding(p, [path[:, k] / scale for k in range(path.shape[1])])


def sklearn_lasso(p):
    """Non-negative lasso path, each point rounded."""
    from sklearn.linear_model import lasso_path

    _, coefficients, _ = lasso_path(p.B, -p.t, positive=True, n_alphas=40, eps=1e-4)
    return best_rounding(p, list(coefficients.T))


def l0learn(p):
    """L0Learn, coordinate descent with swaps, amplitudes boxed to [0, 1]."""
    import l0learn as package

    # Swaps (CDPSI) crash inside L0Learn when a box is set, so: boxed descent plus unboxed swaps.
    fits = [dict(algorithm="CD", lows=0.0, highs=1.0), dict(algorithm="CDPSI")]
    weights = []
    for options in fits:
        fit = package.fit(
            np.asfortranarray(p.B),
            -p.t,
            penalty="L0",
            max_support_size=30,
            intercept=False,
            **options,
        )
        weights += list(fit.coeffs[0].toarray().T)
    return best_rounding(p, weights)


def best_rounding(p, weightings):
    best = None
    for weights in weightings:
        x = p.rounded(np.maximum(weights, 0))
        value = objective(p.t, p.B, p.c, x)
        if best is None or value < best[0]:
            best = (value, x)
    return best[1]


def relax_round(p):
    return p.rounded(relaxation(p.t, p.B, p.c, p.L))


def restricted(p, size=300):
    """A short list for exact solvers: the relaxation's support, then best single strips."""
    weights = relaxation(p.t, p.B, p.c, p.L)
    support = list(np.flatnonzero(weights > 1e-4))
    r = p.t + p.B @ weights
    order = np.argsort(2 * (r @ p.B) + p.c)
    for j in order:
        if len(support) >= size:
            break
        if j not in support:
            support.append(j)
    return np.array(sorted(support))


def scip(p, columns, seconds, start=None):
    from exact import solve

    m, x = solve(p.t, p.B[:, columns], p.c[columns], p.L.tocsr()[:, columns], seconds, start)
    full = np.zeros(len(p.c))
    if x is not None:
        full[columns] = x
    return full, dict(status=m.getStatus(), solver_bound=m.getDualbound() / 1e4)


def scip_full(p):
    """SCIP on the whole dictionary, given the rounded relaxation as a starting point."""
    return scip(p, np.arange(len(p.c)), LIMIT, relax_round(p))


def scip_restricted(p):
    columns = restricted(p)
    start = p.rounded(relaxation(p.t, p.B, p.c, p.L))
    return scip(p, columns, LIMIT, start[columns])


def highs_milp(p, kind):
    """HiGHS has no MIQP, so: mean absolute error (l1) or peak to peak (linf) on the short list.

    The strip and tape charges are rescaled so that they weigh as much against the new error term
    at the starting plan as they did against the squared one.
    """
    import highspy

    columns = restricted(p)
    B, c = p.B[:, columns], p.c[columns]
    n, m = len(columns), len(p.t)
    start = p.greedy(np.zeros(len(p.c)))
    r = p.t + p.B @ start
    squared = r @ r
    h = highspy.Highs()
    h.setOptionValue("output_flag", False)
    h.setOptionValue("time_limit", LIMIT)
    h.setOptionValue("threads", 1)
    x = [h.addIntegral(lb=0, ub=MAX_LAYERS) for _ in range(n)]
    scale = 1000.0
    if kind == "l1":
        error = [h.addVariable(lb=0) for _ in range(m)]
        low = [-e for e in error]
        weight = (np.abs(r - np.median(r)).sum()) / squared / 2
        cost_of_error = sum(error)
    else:
        top = h.addVariable(lb=-highspy.kHighsInf)
        bottom = h.addVariable(lb=-highspy.kHighsInf)
        error, low = [top] * m, [bottom] * m
        weight = np.ptp(r) / squared / 2
        cost_of_error = top - bottom
    offset = h.addVariable(lb=-highspy.kHighsInf)
    for i in range(m):
        value = scale * p.t[i] + h.qsum(scale * B[i, j] * x[j] for j in range(n))
        if kind == "l1":
            value = value - offset
        h.addConstr(value <= error[i])
        h.addConstr(value >= low[i])
    L = p.L.tocsr()[:, columns]
    for cell in range(L.shape[0]):
        inside = L.indices[L.indptr[cell] : L.indptr[cell + 1]]
        if len(inside):
            h.addConstr(h.qsum(x[j] for j in inside) <= MAX_LAYERS)
    h.addConstr(h.qsum(x) <= MAX_STRIPS)
    h.minimize(cost_of_error + h.qsum(scale * weight * c[j] * x[j] for j in range(n)))
    full = np.zeros(len(p.c))
    if h.getInfo().primal_solution_status == 2:
        full[columns] = np.round([h.val(v) for v in x])
    return full, dict(status=str(h.getModelStatus()), mip_gap=h.getInfo().mip_gap)


def cpsat(p):
    """OR-Tools CP-SAT, integer arithmetic (0.1 um units), squared error via products."""
    from ortools.sat.python import cp_model

    columns = restricted(p)
    units = 1e4
    B = np.round(p.B[:, columns] * units).astype(int)
    t = np.round(p.t * units).astype(int)
    m = cp_model.CpModel()
    x = [m.new_int_var(0, MAX_LAYERS, "") for _ in columns]
    squares = []
    reach = int(2 * np.abs(t).max() + 1000)
    for i in range(len(t)):
        r = m.new_int_var(-reach, reach, "")
        m.add(r == int(t[i]) + cp_model.LinearExpr.weighted_sum(x, B[i].tolist()))
        square = m.new_int_var(0, reach * reach, "")
        m.add_multiplication_equality(square, [r, r])
        squares.append(square)
    L = p.L.tocsr()[:, columns]
    for cell in range(L.shape[0]):
        inside = L.indices[L.indptr[cell] : L.indptr[cell + 1]]
        if len(inside):
            m.add(sum(x[j] for j in inside) <= MAX_LAYERS)
    m.add(sum(x) <= MAX_STRIPS)
    cost = np.round(p.c[columns] * units**2).astype(int)
    m.minimize(sum(squares) + cp_model.LinearExpr.weighted_sum(x, cost.tolist()))
    start = p.rounded(relaxation(p.t, p.B, p.c, p.L))
    for j, column in enumerate(columns):
        m.add_hint(x[j], int(start[column]))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = LIMIT
    solver.parameters.num_workers = 1
    status = solver.solve(m)
    full = np.zeros(len(p.c))
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        full[columns] = [solver.value(v) for v in x]
    return full, dict(status=solver.status_name(status))


def alns_package(p, iterations=3000):
    """The `alns` library: remove 1-5 nearby strips, rebuild greedily after one random good strip."""
    from alns import ALNS
    from alns.accept import SimulatedAnnealing
    from alns.select import RouletteWheel
    from alns.stop import MaxIterations

    centres = p.centres

    class Plan:
        def __init__(self, x):
            self.x = x

        def objective(self):
            return objective(p.t, p.B, p.c, self.x)

    def destroy(plan, rng):
        x = plan.x.copy()
        used = np.repeat(np.arange(len(x)), x.astype(int))
        if len(used):
            at = rng.random(2) * 235
            distance = np.linalg.norm(centres[used] - at, axis=1) * (0.5 + rng.random(len(used)))
            for j in used[np.argsort(distance)][: 1 + rng.integers(5)]:
                x[j] -= 1
        return Plan(x)

    def repair(plan, rng):
        x = plan.x.copy()
        change = 2 * ((p.t + p.B @ x) @ p.B) + p.norm + p.c
        forced = rng.choice(np.argpartition(change, 40)[:40])
        if p.fits(x, forced):
            x[forced] += 1
        return Plan(p.greedy(x))

    search = ALNS(np.random.default_rng(1))
    search.add_destroy_operator(destroy)
    search.add_repair_operator(repair)
    start = Plan(p.greedy(np.zeros(len(p.c))))
    step = p.perStrip
    result = search.iterate(
        start,
        RouletteWheel([3, 2, 1, 0.5], 0.8, 1, 1),
        SimulatedAnnealing(step * 0.5, step * 0.005, (0.01) ** (1 / iterations)),
        MaxIterations(iterations),
    )
    return result.best_state.x


def simanneal_package(p, steps=200_000):
    """The `simanneal` library on single moves: add, remove, shift/resize, jump."""
    import random

    from simanneal import Annealer

    random.seed(1)
    neighbours = p.neighbours

    class Search(Annealer):
        copy_strategy = "method"

        def move(self):
            used, layers, r = self.state.used, self.state.layers, self.state.r
            kind = random.random()
            removed = added = None
            if kind < 0.1 or not used:
                added = random.randrange(len(p.c))
            else:
                removed = used.pop(random.randrange(len(used)))
                if kind >= 0.25:
                    near = neighbours(removed)
                    added = random.choice(near) if near else None
                elif kind >= 0.15:
                    added = random.randrange(len(p.c))
            before = self.state.value
            if removed is not None:
                layers[p.cells[removed]] -= 1
                r -= p.B[:, removed]
                self.state.value -= p.c[removed]
            if added is not None and len(used) < MAX_STRIPS and layers[p.cells[added]].max(initial=0) < MAX_LAYERS:
                used.append(added)
                layers[p.cells[added]] += 1
                r += p.B[:, added]
                self.state.value += p.c[added]
            # None makes simanneal call energy() and take the difference itself.
            return None

        def energy(self):
            return self.state.r @ self.state.r + self.state.value

    class Plan:
        def __init__(self, used, layers, r, value):
            self.used, self.layers, self.r, self.value = used, layers, r, value

        def copy(self):
            return Plan(list(self.used), self.layers.copy(), self.r.copy(), self.value)

    x = p.greedy(np.zeros(len(p.c)))
    used = [int(j) for j in np.repeat(np.arange(len(x)), x.astype(int))]
    start = Plan(used, p.layers(x).astype(int), p.t + p.B @ x, float(p.c @ x))
    search = Search(start)
    search.Tmax, search.Tmin, search.steps, search.updates = 2 * p.perStrip, 0.01 * p.perStrip, steps, 0
    best, _ = search.anneal()
    full = np.zeros(len(p.c))
    np.add.at(full, best.used, 1)
    return full


def shortlist(p):
    """Writes the exact solvers' short list for the browser-solver test (browser.mjs)."""
    columns = restricted(p)
    name = f"{sys.argv[2]}.{sys.argv[3].split('/')[-1]}"
    with open(name, "w") as f:
        cells = [p.cells[j].tolist() for j in columns]
        json.dump(dict(t=p.t.tolist(), B=p.B[:, columns].T.tolist(), c=p.c[columns].tolist(), cells=cells), f)
    return np.zeros(len(p.c))


METHODS = {
    "shortlist": shortlist,
    "greedy": lambda p: p.greedy(np.zeros(len(p.c))),
    "sklearn-omp": sklearn_omp,
    "sklearn-lasso": sklearn_lasso,
    "l0learn": l0learn,
    "clarabel-round": relax_round,
    "scip-full": scip_full,
    "scip-short": scip_restricted,
    "highs-l1": lambda p: highs_milp(p, "l1"),
    "highs-peak": lambda p: highs_milp(p, "linf"),
    "cpsat-short": cpsat,
    "alns": alns_package,
    "simanneal": simanneal_package,
}


def problem(path):
    d, t, B, c, L = load(path)
    p = Plans(t, B, c, L)
    strips = d["strips"]
    p.cells = [np.array(cells, dtype=int) for cells in d["cells"]]
    p.perStrip = len(t) * 0.003**2
    p.centres = np.array([[(s["x0"] + s["x1"]) / 2, (s["y0"] + s["y1"]) / 2] for s in strips])
    index = {(s["x0"], s["x1"], s["y0"], s["y1"], s["stripWidth"]): j for j, s in enumerate(strips)}
    cache = {}

    def neighbours(j):
        if j not in cache:
            s = strips[j]
            moves = [
                m
                for d in (-20, -10, 10, 20)
                for m in ((d, d, 0, 0), (0, 0, d, d), (d, 0, 0, 0), (0, d, 0, 0), (0, 0, d, 0), (0, 0, 0, d))
            ]
            keys = [(s["x0"] + a, s["x1"] + b, s["y0"] + e, s["y1"] + f, s["stripWidth"]) for a, b, e, f in moves]
            cache[j] = [index[k] for k in keys if k in index]
        return cache[j]

    p.neighbours = neighbours
    return d, p


if __name__ == "__main__":
    method, out, path = sys.argv[1:]
    d, p = problem(path)
    wall, cpu = time.time(), time.process_time()
    result = METHODS[method](p)
    x, extra = result if isinstance(result, tuple) else (result, {})
    cpu, wall = time.process_time() - cpu, time.time() - wall
    assert np.all(x >= 0) and np.allclose(x, np.round(x)) and x.sum() <= MAX_STRIPS
    assert np.all(p.layers(x) <= MAX_LAYERS), "layer limit"
    r = p.t + p.B @ x
    used = np.repeat(np.arange(len(x)), np.round(x).astype(int))
    strips = [d["strips"][j] for j in used]
    row = dict(
        case=d["case"],
        method=method,
        J=objective(p.t, p.B, p.c, x),
        rms=float(np.sqrt(np.mean(r**2))),
        pv=float(np.ptp(r)),
        n=len(used),
        metres=sum(max(s["x1"] - s["x0"], s["y1"] - s["y0"]) for s in strips) / 1000,
        cpu=cpu,
        wall=wall,
        **extra,
    )
    with open(out, "a") as f:
        f.write(json.dumps(row) + "\n")
