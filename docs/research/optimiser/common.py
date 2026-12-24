"""Loads a problem written by export.ts: minimise |t + B x|^2 + c'x, x integer >= 0."""

import json
import os

import numpy as np
from scipy import sparse

MAX_LAYERS = 4
MAX_STRIPS = 25


def load(path):
    d = json.load(open(path))
    cache = path + ".npy"
    if os.path.exists(cache):
        A = np.load(cache)
    else:
        xs, ys = np.array(d["xs"]), np.array(d["ys"])
        # rows of the grid are y, columns x
        A = (ys[d["yi"]][:, :, None] * xs[d["xi"]][:, None, :]).reshape(len(d["xi"]), -1).T
        A -= A.mean(axis=0)
        np.save(cache, A)
    rows = [c for cells in d["cells"] for c in cells]
    cols = [j for j, cells in enumerate(d["cells"]) for _ in cells]
    L = sparse.csc_matrix((np.ones(len(rows)), (rows, cols)), shape=(576, A.shape[1]))
    return d, np.array(d["target"]), d["h"] * A, np.array(d["cost"]), L


def objective(t, B, c, x):
    r = t + B @ x
    return float(r @ r + c @ x)
