"""
Step 4 Analysis: Actual Road-Network Shortest Distance & Connectivity
- Builds an undirected road graph in EPSG:32643 (metres) from ALL consecutive vertices
  of roads_utm.gpkg (no external packages needed: uses Python built-in heapq).
- Uses multi-source Dijkstra from all 240 snapped hospital nodes (plus snap distances)
  to compute shortest road-network distance to the nearest hospital for every village/town.
- Computes:
  - village_to_road_km (distance to nearest main road node — road access gap)
  - road_density_km_km2 (main road km per km2 inside each village polygon)
  - network_hosp_km (village -> road -> shortest path -> hospital)
  - detour_ratio (network_hosp_km / straight_line_hosp_km)
  - Road-network coverage at 1, 3, 5, 10 km vs straight-line coverage (zero double counting)

Important Limitation:
- roads_utm.gpkg contains MAIN roads only (trunk, primary, secondary, tertiary) from OpenStreetMap.
  Village/local streets are excluded, so snap distances reflect distance to the nearest main road.

Outputs (does NOT overwrite existing files):
- gis-data/tirunelveli_villages_network.gpkg
- gis-data/network_summary.json
"""

import heapq
import json
import math
import os
from collections import defaultdict

import geopandas as gpd
import numpy as np
from shapely.geometry import LineString, MultiLineString
from shapely.strtree import STRtree
from shapely.geometry import Point

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GIS_DIR = os.path.join(BASE_DIR, "..", "gis-data")

VILLAGES_PATH = os.path.join(GIS_DIR, "tirunelveli_villages_analyzed.gpkg")
HOSPITALS_PATH = os.path.join(GIS_DIR, "hospitals_utm.gpkg")
ROADS_PATH = os.path.join(GIS_DIR, "roads_utm.gpkg")

OUT_GPKG = os.path.join(GIS_DIR, "tirunelveli_villages_network.gpkg")
OUT_JSON = os.path.join(GIS_DIR, "network_summary.json")

THRESHOLDS_KM = [1, 3, 5, 10]


def snap_key(x, y):
    # Snap vertices within 1 metre in EPSG:32643
    return (round(x), round(y))


def iter_lines(geom):
    if geom is None or geom.is_empty:
        return
    if isinstance(geom, LineString):
        yield geom
    elif isinstance(geom, MultiLineString):
        for part in geom.geoms:
            if not part.is_empty:
                yield part


def build_graph(roads_gdf):
    adj = defaultdict(list)
    total_len_m = 0.0
    edge_count = 0

    for geom in roads_gdf.geometry.values:
        for line in iter_lines(geom):
            coords = list(line.coords)
            for i in range(len(coords) - 1):
                x1, y1 = coords[i][0], coords[i][1]
                x2, y2 = coords[i + 1][0], coords[i + 1][1]
                u = snap_key(x1, y1)
                v = snap_key(x2, y2)
                if u == v:
                    continue
                w = math.hypot(x2 - x1, y2 - y1)
                adj[u].append((v, w))
                adj[v].append((u, w))
                total_len_m += w
                edge_count += 1

    return adj, edge_count, total_len_m


def largest_component_nodes(adj):
    visited = set()
    best = set()
    comp_sizes = []

    for start in adj:
        if start in visited:
            continue
        stack = [start]
        comp = set()
        visited.add(start)
        while stack:
            node = stack.pop()
            comp.add(node)
            for nxt, _ in adj[node]:
                if nxt not in visited:
                    visited.add(nxt)
                    stack.append(nxt)
        comp_sizes.append(len(comp))
        if len(comp) > len(best):
            best = comp

    comp_sizes.sort(reverse=True)
    return best, comp_sizes


def main():
    villages = gpd.read_file(VILLAGES_PATH)
    hospitals = gpd.read_file(HOSPITALS_PATH)
    roads = gpd.read_file(ROADS_PATH)

    for name, gdf in [("villages", villages), ("hospitals", hospitals), ("roads", roads)]:
        if gdf.crs is None or gdf.crs.to_epsg() != 32643:
            raise ValueError(f"{name} must be in EPSG:32643!")

    adj, edge_count, total_len_m = build_graph(roads)
    main_nodes, comp_sizes = largest_component_nodes(adj)
    node_list = list(main_nodes)
    node_pts = [Point(x, y) for x, y in node_list]
    node_tree = STRtree(node_pts)

    print(f"Graph built: {len(adj):,} nodes, {edge_count:,} edges, {total_len_m/1000:.1f} km")
    print(f"Components: {len(comp_sizes)} (largest has {len(main_nodes):,} / {len(adj):,} nodes = {len(main_nodes)/len(adj)*100:.2f}%)")

    # Multi-source Dijkstra from all 240 hospitals snapped to main connected road network
    hospitals = hospitals.copy()
    hospitals["clean_name"] = hospitals["name"].fillna("Unnamed hospital").astype(str)

    dist = {}
    nearest_hosp = {}
    pq = []

    hosp_snap_dists = []
    for geom, hname in zip(hospitals.geometry.values, hospitals["clean_name"].values):
        idx = int(node_tree.nearest(geom))
        node = node_list[idx]
        snap_d = float(geom.distance(node_pts[idx]))
        hosp_snap_dists.append(snap_d)
        if node not in dist or snap_d < dist[node]:
            dist[node] = snap_d
            nearest_hosp[node] = hname
            heapq.heappush(pq, (snap_d, node, hname))

    while pq:
        d, u, hname = heapq.heappop(pq)
        if d > dist.get(u, math.inf):
            continue
        for v, w in adj[u]:
            nd = d + w
            if nd < dist.get(v, math.inf):
                dist[v] = nd
                nearest_hosp[v] = hname
                heapq.heappush(pq, (nd, v, hname))

    # Compute per-village road access, network distance, detour ratio & road density
    rep_pts = villages.geometry.representative_point()
    v_to_road_km = []
    net_hosp_km = []
    net_hosp_name = []
    detour_ratios = []
    road_km_inside = []
    road_density = []

    road_tree = STRtree(roads.geometry.values)

    for poly, pt, sl_km, area_km2 in zip(
        villages.geometry.values,
        rep_pts.values,
        villages["nearest_hosp_km"].values,
        villages["area_km2"].values,
    ):
        idx = int(node_tree.nearest(pt))
        node = node_list[idx]
        snap_m = float(pt.distance(node_pts[idx]))
        total_m = snap_m + dist[node]
        n_km = total_m / 1000.0

        v_to_road_km.append(round(snap_m / 1000.0, 3))
        net_hosp_km.append(round(n_km, 3))
        net_hosp_name.append(nearest_hosp[node])
        detour_ratios.append(round(n_km / sl_km, 2) if sl_km > 0.05 else 1.0)

        # Clip main roads inside polygon for road density
        cand_idxs = road_tree.query(poly, predicate="intersects")
        r_m = 0.0
        for ci in cand_idxs:
            r_m += roads.geometry.values[ci].intersection(poly).length
        r_km = r_m / 1000.0
        road_km_inside.append(round(r_km, 2))
        road_density.append(round(r_km / area_km2, 3) if area_km2 > 0 else 0.0)

    villages = villages.copy()
    villages["village_to_road_km"] = v_to_road_km
    villages["network_hosp_km"] = net_hosp_km
    villages["network_hosp_name"] = net_hosp_name
    villages["detour_ratio"] = detour_ratios
    villages["main_road_km"] = road_km_inside
    villages["road_density_km_km2"] = road_density

    # Flag poor road connectivity (village > 2 km from any main road OR zero main road inside)
    villages["poor_road_access"] = (villages["village_to_road_km"] > 2.0) | (villages["main_road_km"] == 0)

    for r in THRESHOLDS_KM:
        villages[f"net_cov_{r}km"] = villages["network_hosp_km"] <= r

    villages.to_file(OUT_GPKG, driver="GPKG")

    # Summary statistics across populated units
    populated = villages[villages["pop"] > 0]
    total_pop = int(populated["pop"].sum())
    pop_units = int(len(populated))

    n_vals = populated["network_hosp_km"].values
    p_vals = populated["pop"].values
    net_pw_mean = float(np.sum(n_vals * p_vals) / np.sum(p_vals))

    coverage_compare = []
    for r in THRESHOLDS_KM:
        nc = populated[populated["network_hosp_km"] <= r]
        nn = populated[populated["network_hosp_km"] > r]
        sc = populated[populated["nearest_hosp_km"] <= r]
        nc_pop = int(nc["pop"].sum())
        nn_pop = int(nn["pop"].sum())
        assert nc_pop + nn_pop == total_pop, "Network coverage sum mismatch!"
        coverage_compare.append({
            "radius_km": r,
            "network_covered_pop": nc_pop,
            "network_not_covered_pop": nn_pop,
            "network_covered_pct": round((nc_pop / total_pop) * 100, 2),
            "network_not_covered_pct": round((nn_pop / total_pop) * 100, 2),
            "network_covered_units": int(len(nc)),
            "network_not_covered_units": int(len(nn)),
            "straight_line_covered_pct": round((int(sc["pop"].sum()) / total_pop) * 100, 2),
        })

    poor_df = populated[populated["poor_road_access"]]
    poor_pop = int(poor_df["pop"].sum())

    cols = [
        "village", "subdistric", "pop", "nearest_hosp_km", "network_hosp_km",
        "detour_ratio", "village_to_road_km", "main_road_km", "road_density_km_km2", "network_hosp_name"
    ]
    farthest_net = populated.sort_values("network_hosp_km", ascending=False).head(10)[cols].to_dict(orient="records")
    worst_road_pop = poor_df.sort_values("pop", ascending=False).head(10)[cols].to_dict(orient="records")

    summary = {
        "method": "Multi-source Dijkstra shortest path on OSM main roads (EPSG:32643), village rep. point snapped to nearest main-road vertex",
        "limitation": "Main roads only (trunk, primary, secondary, tertiary); village/local roads are excluded.",
        "graph_stats": {
            "total_nodes": int(len(adj)),
            "main_component_nodes": int(len(main_nodes)),
            "connected_pct": round((len(main_nodes) / len(adj)) * 100, 2),
            "edges": int(edge_count),
            "total_road_km": round(total_len_m / 1000.0, 1),
            "components": int(len(comp_sizes)),
            "avg_hospital_snap_m": round(float(np.mean(hosp_snap_dists)), 1),
            "max_hospital_snap_m": round(float(np.max(hosp_snap_dists)), 1),
        },
        "network_distance_stats_km": {
            "min_km": round(float(n_vals.min()), 2),
            "mean_unweighted_km": round(float(n_vals.mean()), 2),
            "mean_pop_weighted_km": round(net_pw_mean, 2),
            "max_km": round(float(n_vals.max()), 2),
            "mean_detour_ratio": round(float(populated["detour_ratio"].mean()), 2),
        },
        "poor_road_connectivity": {
            "criteria": "village representative point > 2 km from nearest main road OR 0 km of main road inside polygon",
            "affected_units": int(len(poor_df)),
            "affected_pop": poor_pop,
            "affected_pct": round((poor_pop / total_pop) * 100, 2),
        },
        "coverage_comparison": coverage_compare,
        "farthest_10_by_road": farthest_net,
        "top_10_populated_poor_road": worst_road_pop,
    }

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)

    print("\n=== ROAD-NETWORK DISTANCE STATS (POPULATED) ===")
    print(f"Min: {n_vals.min():.2f} km | Mean: {n_vals.mean():.2f} km | Pop-weighted: {net_pw_mean:.2f} km | Max: {n_vals.max():.2f} km")
    print(f"Mean detour ratio (road / straight-line): {populated['detour_ratio'].mean():.2f}x")
    print(f"Avg hospital snap to main road: {np.mean(hosp_snap_dists):.1f} m (max {np.max(hosp_snap_dists):.1f} m)")
    print("\n=== COVERAGE: ROAD-NETWORK vs STRAIGHT-LINE ===")
    for c in coverage_compare:
        print(f"{c['radius_km']:>2} km | Road: {c['network_covered_pop']:>9,} ({c['network_covered_pct']:>5.2f}%) vs Straight-line: {c['straight_line_covered_pct']:>5.2f}% | Units: {c['network_covered_units']}/{pop_units}")
    print(f"\n=== POOR ROAD CONNECTIVITY ===")
    print(f"{len(poor_df)}/{pop_units} units | {poor_pop:,} people ({poor_pop/total_pop*100:.2f}%)")
    print("\n=== FARTHEST 10 BY ROAD NETWORK ===")
    for r in farthest_net:
        print(f"  {r['village']:<26} ({r['subdistric']:<13}) pop={r['pop']:>6,} sl={r['nearest_hosp_km']:>5.2f} road={r['network_hosp_km']:>5.2f} ({r['detour_ratio']:.2f}x) -> {r['network_hosp_name']}")
    print("\nSaved:", OUT_GPKG)
    print("Saved:", OUT_JSON)


if __name__ == "__main__":
    main()
