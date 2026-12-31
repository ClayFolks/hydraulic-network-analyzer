# Made by Farbod Yekta.
"""Hydraulic Pipe Network & Water-Hammer Analyzer - Hardy-Cross and Joukowsky solver with FastAPI."""
from __future__ import annotations

import argparse
import json
import math
import sqlite3
from pathlib import Path

import numpy as np

G = 9.80665
NU = 1.004e-6
RHO = 998.2
K_WATER = 2.19e9
E_MOD = {"steel": 200e9, "ductile": 165e9, "cast": 100e9, "pvc": 3.0e9, "hdpe": 0.8e9, "concrete": 25e9}

NODES = [
    ("R", 0, 0.0, 62.0), ("A", 4, 0.018, None), ("B", 6, 0.022, None), ("C", 9, 0.016, None),
    ("D", 3, 0.020, None), ("E", 5, 0.026, None), ("F", 8, 0.014, None), ("T", 12, 0.0, None),
]
PIPES = [
    ("P1", "R", "A", 420, 0.40), ("P2", "R", "D", 460, 0.35), ("P3", "A", "B", 380, 0.30),
    ("P4", "D", "E", 400, 0.30), ("P5", "A", "D", 340, 0.25), ("P6", "B", "E", 360, 0.25),
    ("P7", "B", "C", 350, 0.25), ("P8", "E", "F", 360, 0.25), ("P9", "C", "F", 300, 0.20),
    ("P10", "C", "T", 260, 0.25), ("P11", "F", "T", 240, 0.20),
]
LOOPS = [
    [("P1", 1), ("P5", 1), ("P2", -1)],
    [("P3", 1), ("P6", 1), ("P4", -1), ("P5", -1)],
    [("P7", 1), ("P9", 1), ("P8", -1), ("P6", -1)],
    [("P10", 1), ("P11", -1), ("P9", -1)],
]


def friction(Re, eps, D):
    if Re < 2300:
        return 64 / max(Re, 1)
    return 0.25 / math.log10(eps / (3.7 * D) + 5.74 / Re ** 0.9) ** 2


def pipe_head(Q, L, D, eps, pump=None):
    A = math.pi * D * D / 4
    V = abs(Q) / A
    f = friction(V * D / NU, eps, D)
    r = f * L / (2 * G * D * A * A)
    h = r * Q * abs(Q)
    if pump and Q > 0:
        h -= pump[0] - pump[1] * Q * Q
    return h


def pipe_grad(Q, L, D, eps, pump=None):
    A = math.pi * D * D / 4
    V = abs(Q) / A
    f = friction(V * D / NU, eps, D)
    r = f * L / (2 * G * D * A * A)
    d = 2 * r * abs(Q)
    if pump and Q > 0:
        d += 2 * pump[1] * Q
    return max(d, 1e-9)


def solve(demand_scale=1.0, pump_on=True, roughness=0.00026, reservoir_head=62.0, pump=(18.0, 900.0)):
    demand = {n[0]: n[2] * demand_scale for n in NODES}
    pipes = {p[0]: p for p in PIPES}
    # spanning tree from reservoir
    adj = {}
    for p in PIPES:
        adj.setdefault(p[1], []).append((p[2], p))
        adj.setdefault(p[2], []).append((p[1], p))
    parent, seen, order, queue = {}, {"R"}, [], ["R"]
    while queue:
        u = queue.pop(0)
        for v, p in adj.get(u, []):
            if v not in seen:
                seen.add(v); parent[v] = (u, p); queue.append(v); order.append(v)
    need = dict(demand)
    Q = {p[0]: 0.0 for p in PIPES}
    for v in reversed(order):
        u, p = parent[v]
        Q[p[0]] = need[v] if p[1] == u else -need[v]
        need[u] += need[v]
    it = 0
    for it in range(1, 301):
        maxc = 0.0
        for loop in LOOPS:
            num = den = 0.0
            for pid, s in loop:
                _, _, _, L, D = pipes[pid]
                q = Q[pid] * s
                pk = pump if (pump_on and pid == "P1") else None
                num += pipe_head(q, L, D, roughness, pk)
                den += pipe_grad(q, L, D, roughness, pk)
            dQ = -num / den
            for pid, s in loop:
                Q[pid] += dQ * s
            maxc = max(maxc, abs(dQ))
        if maxc < 1e-9:
            break
    heads = {"R": reservoir_head}
    queue = ["R"]
    while queue:
        u = queue.pop(0)
        for p in PIPES:
            pk = pump if (pump_on and p[0] == "P1") else None
            h = pipe_head(Q[p[0]], p[3], p[4], roughness, pk)
            if p[1] == u and p[2] not in heads:
                heads[p[2]] = heads[u] - h; queue.append(p[2])
            elif p[2] == u and p[1] not in heads:
                heads[p[1]] = heads[u] + h; queue.append(p[1])
    elev = {n[0]: n[1] for n in NODES}
    return {
        "iterations": it,
        "flows_m3_s": Q,
        "heads_m": heads,
        "pressure_head_m": {k: heads[k] - elev[k] for k in heads},
    }


def wave_speed(material, D, wall):
    E = E_MOD[material]
    return math.sqrt(K_WATER / RHO / (1 + (K_WATER / E) * (D / wall)))


def water_hammer(material="steel", D=0.3, wall=0.008, length=800.0, velocity=1.5, closure=0.5):
    c = wave_speed(material, D, wall)
    period = 2 * length / c
    jouk = c * velocity / G
    rise = jouk if closure <= period else jouk * period / closure
    return {"wave_speed_m_s": c, "pipe_period_s": period, "joukowsky_rise_m": jouk, "surge_rise_m": rise, "rapid_closure": closure <= period}


def store(db: Path, result: dict):
    schema = Path(__file__).resolve().parent.parent / "sql" / "municipal_network.sql"
    con = sqlite3.connect(db)
    con.executescript(schema.read_text())
    con.execute("INSERT INTO solutions (iterations, result_json) VALUES (?, ?)", (result["iterations"], json.dumps(result)))
    con.commit(); con.close()


def build_app():
    from fastapi import FastAPI
    app = FastAPI(title="Hydraulic Network Analyzer API", version="1.0.0")

    @app.get("/health")
    def health():
        return {"status": "ok", "publisher": "ClayFolks"}

    @app.get("/network")
    def network(demand_scale: float = 1.0, pump: bool = True):
        return solve(demand_scale, pump)

    @app.get("/surge")
    def surge(material: str = "steel", diameter_m: float = 0.3, wall_m: float = 0.008, length_m: float = 800, velocity_m_s: float = 1.5, closure_s: float = 0.5):
        return water_hammer(material, diameter_m, wall_m, length_m, velocity_m_s, closure_s)

    return app


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--serve", action="store_true")
    ap.add_argument("--port", type=int, default=8788)
    ap.add_argument("--db", type=Path)
    a = ap.parse_args()
    if a.serve:
        import uvicorn
        uvicorn.run(build_app(), host="127.0.0.1", port=a.port)
        return
    res = solve()
    res["surge"] = water_hammer()
    if a.db:
        store(a.db, res)
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
