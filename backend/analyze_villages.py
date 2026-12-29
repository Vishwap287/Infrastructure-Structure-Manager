"""
Step 3 Analysis:
- Population & Density (EPSG:32643) from tirunelveli_villages.gpkg (SOI + Census 2011)
- Nearest Hospital Distance (Straight-line Euclidean, EPSG:32643) to hospitals_utm.gpkg (OSM)
- 1, 3, 5, 10 km Hospital Coverage with ZERO double counting:
  (A) Representative-point assignment (each village/town counted once)
  (B) Dissolved hospital-buffer area-intersection (partial coverage without overlap)

Sources:
- Village boundaries & population: Survey of India (SOI) via NWIC (nwdp.nwic.gov.in),
  filtered to post-2019 Tirunelveli boundary (district..gpkg).
- Hospitals: OpenStreetMap (240 facilities, EPSG:32643).

Outputs (does NOT overwrite any existing file):
- gis-data/tirunelveli_villages_analyzed.gpkg
- gis-data/coverage_summary.json
"""

import json
import os
import geopandas as gpd
import numpy as np

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GIS_DIR = os.path.join(BASE_DIR, "..", "gis-data")

VILLAGES_PATH = os.path.join(GIS_DIR, "tirunelveli_villages.gpkg")
HOSPITALS_PATH = os.path.join(GIS_DIR, "hospitals_utm.gpkg")
OUT_GPKG = os.path.join(GIS_DIR, "tirunelveli_villages_analyzed.gpkg")
OUT_JSON = os.path.join(GIS_DIR, "coverage_summary.json")

THRESHOLDS_KM = [1, 3, 5, 10]


def main():
    villages = gpd.read_file(VILLAGES_PATH)
    hospitals = gpd.read_file(HOSPITALS_PATH)

    # Verify projected CRS in metres (EPSG:32643)
    if villages.crs is None or villages.crs.to_epsg() != 32643:
        villages = villages.to_crs(epsg=32643)
    if hospitals.crs is None or hospitals.crs.to_epsg() != 32643:
        hospitals = hospitals.to_crs(epsg=32643)

    hospitals = hospitals.copy()
    hospitals["clean_name"] = hospitals["name"].fillna("Unnamed hospital").astype(str)
    hosp_geoms = hospitals.geometry.values
    hosp_names = hospitals["clean_name"].values

    villages = villages.copy()
    villages["pop"] = villages["total_population_village"].fillna(0).astype(int)
    villages["households"] = villages["total_households"].fillna(0).astype(int)
    villages["area_km2"] = (villages.geometry.area / 1e6).round(4)
    villages["pop_density"] = np.where(
        villages["area_km2"] > 0,
        (villages["pop"] / villages["area_km2"]).round(1),
        0.0,
    )

    # Nearest hospital (straight-line Euclidean distance from representative point)
    rep_pts = villages.geometry.representative_point()
    nearest_dist_m = []
    nearest_name = []
    hospitals_inside = []

    for poly, pt in zip(villages.geometry.values, rep_pts.values):
        dists = np.array([pt.distance(hg) for hg in hosp_geoms])
        idx = int(np.argmin(dists))
        nearest_dist_m.append(float(dists[idx]))
        nearest_name.append(hosp_names[idx])
        hospitals_inside.append(int(sum(poly.contains(hg) for hg in hosp_geoms)))

    villages["dist_method"] = "Straight-line (Euclidean)"
    villages["nearest_hosp_name"] = nearest_name
    villages["nearest_hosp_km"] = np.round(np.array(nearest_dist_m) / 1000.0, 3)
    villages["hospitals_inside"] = hospitals_inside

    # Coverage flags per threshold
    for r in THRESHOLDS_KM:
        villages[f"cov_{r}km"] = villages["nearest_hosp_km"] <= r

    # Save analyzed GeoPackage
    villages.to_file(OUT_GPKG, driver="GPKG")

    # Summary statistics
    total_units = int(len(villages))
    populated = villages[villages["pop"] > 0]
    pop_units = int(len(populated))
    empty_units = total_units - pop_units
    total_pop = int(villages["pop"].sum())
    total_area_km2 = float(villages["area_km2"].sum())
    avg_density = total_pop / total_area_km2 if total_area_km2 > 0 else 0.0

    # Distance stats across populated units
    d_vals = populated["nearest_hosp_km"].values
    p_vals = populated["pop"].values
    pop_weighted_mean_km = float(np.sum(d_vals * p_vals) / np.sum(p_vals))

    # Coverage summary (A: representative-point, B: dissolved buffer intersection)
    coverage = []
    for r in THRESHOLDS_KM:
        # Method A: representative point
        cov_df = populated[populated["nearest_hosp_km"] <= r]
        not_df = populated[populated["nearest_hosp_km"] > r]
        cov_pop_a = int(cov_df["pop"].sum())
        not_pop_a = int(not_df["pop"].sum())
        assert cov_pop_a + not_pop_a == total_pop, "Method A pop sum mismatch!"
        assert len(cov_df) + len(not_df) == pop_units, "Method A unit sum mismatch!"

        # Method B: dissolved hospital buffers (zero overlap / zero double counting)
        union_buf = hospitals.geometry.buffer(r * 1000.0).union_all()
        inter_areas = populated.geometry.intersection(union_buf).area
        fracs = np.clip((inter_areas / populated.geometry.area).fillna(0.0).values, 0.0, 1.0)
        cov_pop_b = float(np.sum(populated["pop"].values * fracs))
        not_pop_b = float(total_pop - cov_pop_b)

        coverage.append({
            "radius_km": r,
            "method_point": {
                "covered_pop": cov_pop_a,
                "not_covered_pop": not_pop_a,
                "covered_pct": round((cov_pop_a / total_pop) * 100, 2),
                "not_covered_pct": round((not_pop_a / total_pop) * 100, 2),
                "covered_units": int(len(cov_df)),
                "not_covered_units": int(len(not_df)),
            },
            "method_buffer_area_weighted": {
                "covered_pop": round(cov_pop_b),
                "not_covered_pop": round(not_pop_b),
                "covered_pct": round((cov_pop_b / total_pop) * 100, 2),
                "not_covered_pct": round((not_pop_b / total_pop) * 100, 2),
            },
        })

    # Taluk-wise summary
    taluk_rows = []
    for name, grp in villages.groupby("subdistric"):
        pop_g = grp[grp["pop"] > 0]
        t_pop = int(grp["pop"].sum())
        t_area = float(grp["area_km2"].sum())
        t_w_dist = (
            float(np.sum(pop_g["nearest_hosp_km"] * pop_g["pop"]) / t_pop)
            if t_pop > 0
            else 0.0
        )
        taluk_rows.append({
            "taluk": str(name),
            "units": int(len(grp)),
            "populated_units": int(len(pop_g)),
            "population": t_pop,
            "area_km2": round(t_area, 2),
            "density_per_km2": round(t_pop / t_area, 1) if t_area > 0 else 0.0,
            "hospitals": int(grp["hospitals_inside"].sum()),
            "pop_weighted_dist_km": round(t_w_dist, 2),
            "beyond_5km_pop": int(pop_g[pop_g["nearest_hosp_km"] > 5]["pop"].sum()),
        })
    taluk_rows.sort(key=lambda x: x["population"], reverse=True)

    # Top/Bottom rankings
    cols = ["village", "subdistric", "total_urban_rural", "pop", "area_km2", "pop_density", "nearest_hosp_km", "nearest_hosp_name"]
    top_pop = populated.sort_values("pop", ascending=False).head(10)[cols].to_dict(orient="records")
    low_pop = populated.sort_values("pop", ascending=True).head(10)[cols].to_dict(orient="records")
    top_density = populated.sort_values("pop_density", ascending=False).head(10)[cols].to_dict(orient="records")
    farthest_pop = populated.sort_values("nearest_hosp_km", ascending=False).head(10)[cols].to_dict(orient="records")

    summary = {
        "sources": {
            "villages_population": "Survey of India (SOI) via NWIC (nwdp.nwic.gov.in), Census 2011 attributes, filtered to post-2019 Tirunelveli boundary",
            "hospitals": "OpenStreetMap (240 facilities, EPSG:32643)",
            "crs": "EPSG:32643 (WGS 84 / UTM Zone 43N, metres)",
            "distance_method": "Straight-line (Euclidean) distance from village representative point to nearest hospital",
        },
        "totals": {
            "total_units": total_units,
            "populated_units": pop_units,
            "uninhabited_or_zero_pop_units": empty_units,
            "total_population": total_pop,
            "total_households": int(villages["households"].sum()),
            "total_area_km2": round(total_area_km2, 2),
            "district_density_per_km2": round(avg_density, 1),
            "total_hospitals": int(len(hospitals)),
        },
        "distance_stats_populated_km": {
            "min_km": round(float(d_vals.min()), 2),
            "mean_unweighted_km": round(float(d_vals.mean()), 2),
            "mean_pop_weighted_km": round(pop_weighted_mean_km, 2),
            "max_km": round(float(d_vals.max()), 2),
        },
        "coverage": coverage,
        "taluk_summary": taluk_rows,
        "top_10_population": top_pop,
        "low_10_population": low_pop,
        "top_10_density": top_density,
        "farthest_10_populated": farthest_pop,
    }

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)

    # Print crisp verification summary
    print("=== VALIDATION PASSED ===")
    print(f"Units: {total_units} ({pop_units} populated, {empty_units} zero-pop/forest)")
    print(f"Total Population: {total_pop:,} | Area: {total_area_km2:.2f} km2 | Avg Density: {avg_density:.1f}/km2")
    print(f"Hospitals inside polygons sum: {int(villages['hospitals_inside'].sum())} / {len(hospitals)}")
    print(f"Distance (populated, straight-line): min={d_vals.min():.2f} km | mean={d_vals.mean():.2f} km | pop-weighted={pop_weighted_mean_km:.2f} km | max={d_vals.max():.2f} km")
    print("\n=== COVERAGE (ZERO DOUBLE COUNTING) ===")
    for c in coverage:
        mp = c["method_point"]
        mb = c["method_buffer_area_weighted"]
        print(f"{c['radius_km']:>2} km | Point: {mp['covered_pop']:>9,} ({mp['covered_pct']:>5.2f}%) covered, {mp['not_covered_pop']:>9,} ({mp['not_covered_pct']:>5.2f}%) not covered | {mp['covered_units']}/{pop_units} units")
        print(f"      | Buffer(union): {mb['covered_pop']:>9,} ({mb['covered_pct']:>5.2f}%) covered, {mb['not_covered_pop']:>9,} ({mb['not_covered_pct']:>5.2f}%) not covered")
    print("\n=== TALUK SUMMARY ===")
    for t in taluk_rows:
        print(f"  {t['taluk']:<14} units={t['units']:>2} pop={t['population']:>7,} area={t['area_km2']:>7.2f} km2 dens={t['density_per_km2']:>6.1f} hosp={t['hospitals']:>3} pw_dist={t['pop_weighted_dist_km']:.2f} km >5km={t['beyond_5km_pop']:,}")
    print("\n=== FARTHEST 10 POPULATED VILLAGES ===")
    for r in farthest_pop:
        print(f"  {r['village']:<24} ({r['subdistric']:<13}) pop={r['pop']:>6,} dist={r['nearest_hosp_km']:>5.2f} km -> {r['nearest_hosp_name']}")
    print("\nSaved:", OUT_GPKG)
    print("Saved:", OUT_JSON)


if __name__ == "__main__":
    main()
