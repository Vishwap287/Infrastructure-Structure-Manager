"""
Computes the remaining spatial-statistics metrics from the base research paper:
  Haq et al., Discover Geoscience (2025) 3:135
  "Geospatial investigation of healthcare infrastructure disparities in Bathinda district of Punjab, India"

Metrics computed from REAL Tirunelveli data (EPSG:32643, zero fake values, zero extra dependencies):
  1. Average Nearest Neighbor (ANN) — NNR, observed/expected mean distance, z-score, p-value (Sec 2.3.1, Eq. 1)
  2. Facility Ratio (PHFR per 10,000 people) — district, taluk, and village stats (Sec 2.3.2, Eq. 2)
     NOTE: Uses ALL mapped OSM hospitals (240), not government-only SC/PHC/CHC facilities.
  3. % Villages Served (>= 1 hospital inside boundary) vs Underserved (0) (Sec 3.1 / Fig. 2c)
  4. Coefficient of Variation (CV % = (sd / mean) * 100) across the 5 taluks (Sec 2.3.4, Eq. 6)

Output (does NOT overwrite any existing GIS file):
  - gis-data/paper_metrics_summary.json
"""

import json
import math
import os

import geopandas as gpd
import numpy as np

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GIS_DIR = os.path.join(BASE_DIR, "..", "gis-data")

DISTRICT_PATH = os.path.join(GIS_DIR, "district..gpkg")
HOSPITALS_PATH = os.path.join(GIS_DIR, "hospitals_utm.gpkg")
VILLAGES_PATH = os.path.join(GIS_DIR, "tirunelveli_villages_priority.gpkg")
OUT_JSON = os.path.join(GIS_DIR, "paper_metrics_summary.json")


def compute_ann(hospitals, area_m2):
    """Exact Average Nearest Neighbor (ANN) formula from Haq et al. (2025) & standard GIS."""
    pts = hospitals.geometry.values
    n = len(pts)
    nn_dists = []
    for i in range(n):
        min_d = math.inf
        pi = pts[i]
        for j in range(n):
            if i == j:
                continue
            d = pi.distance(pts[j])
            if d < min_d:
                min_d = d
        nn_dists.append(min_d)

    nn_arr = np.array(nn_dists, dtype=float)
    d_obs = float(nn_arr.mean())
    d_exp = 0.5 / math.sqrt(n / area_m2)
    nnr = d_obs / d_exp
    se = 0.26136 / math.sqrt((n * n) / area_m2)
    z = (d_obs - d_exp) / se
    p_val = math.erfc(abs(z) / math.sqrt(2.0))

    if p_val < 0.01:
        sig = "Statistically significant (p < 0.01, <1% chance of random)"
    elif p_val < 0.05:
        sig = "Statistically significant (p < 0.05, <5% chance of random)"
    else:
        sig = "Not statistically significant (random pattern cannot be rejected)"

    if nnr < 1 and p_val < 0.05:
        pattern = "Clustered"
    elif nnr > 1 and p_val < 0.05:
        pattern = "Dispersed"
    else:
        pattern = "Random"

    return {
        "n_facilities": int(n),
        "study_area_km2": round(area_m2 / 1e6, 2),
        "observed_mean_m": round(d_obs, 2),
        "expected_mean_m": round(d_exp, 2),
        "min_nn_m": round(float(nn_arr.min()), 2),
        "max_nn_m": round(float(nn_arr.max()), 2),
        "nn_ratio": round(nnr, 4),
        "z_score": round(z, 4),
        "p_value": p_val,
        "p_value_display": "< 0.0001" if p_val < 0.0001 else f"{p_val:.6f}",
        "pattern": pattern,
        "significance": sig,
    }


def cv_stat(values, label, unit=""):
    arr = np.array(values, dtype=float)
    mean = float(arr.mean())
    sd = float(arr.std(ddof=1)) if len(arr) > 1 else 0.0
    cv = (sd / mean) * 100.0 if mean > 0 else 0.0
    return {
        "indicator": label,
        "unit": unit,
        "mean": round(mean, 2),
        "std_dev": round(sd, 2),
        "cv_pct": round(cv, 2),
        "disparity_level": (
            "Very High" if cv >= 60 else
            "High" if cv >= 30 else
            "Moderate" if cv >= 15 else
            "Low"
        ),
    }


def main():
    district = gpd.read_file(DISTRICT_PATH).to_crs(epsg=32643)
    hospitals = gpd.read_file(HOSPITALS_PATH).to_crs(epsg=32643)
    villages = gpd.read_file(VILLAGES_PATH).to_crs(epsg=32643)

    area_m2 = float(district.area.sum())
    ann = compute_ann(hospitals, area_m2)

    pop_df = villages[villages["pop"] > 0].copy()
    total_pop = int(pop_df["pop"].sum())
    total_hosp = int(len(hospitals))
    district_phfr = (10000.0 * total_hosp) / total_pop

    # Village served vs underserved (among 275 populated units)
    pop_df["served"] = pop_df["hospitals_inside"] > 0
    pop_df["phfr_10k"] = (10000.0 * pop_df["hospitals_inside"]) / pop_df["pop"]

    served_units = int(pop_df["served"].sum())
    underserved_units = int((~pop_df["served"]).sum())
    served_pop = int(pop_df[pop_df["served"]]["pop"].sum())
    underserved_pop = int(pop_df[~pop_df["served"]]["pop"].sum())
    assert served_units + underserved_units == len(pop_df)
    assert served_pop + underserved_pop == total_pop

    # Taluk-wise breakdown (count ALL hospitals per taluk including zero-pop urban split polygons!)
    all_hosp_by_taluk = villages.groupby("subdistric")["hospitals_inside"].sum().to_dict()
    taluk_rows = []
    for taluk, grp in pop_df.groupby("subdistric"):
        t_pop = int(grp["pop"].sum())
        t_hosp = int(all_hosp_by_taluk.get(taluk, 0))
        t_units = int(len(grp))
        t_served = int(grp["served"].sum())
        t_pw_road = float(np.sum(grp["network_hosp_km"] * grp["pop"]) / t_pop) if t_pop > 0 else 0.0
        taluk_rows.append({
            "taluk": str(taluk),
            "populated_units": t_units,
            "served_units": t_served,
            "underserved_units": t_units - t_served,
            "served_pct": round((t_served / t_units) * 100, 1),
            "underserved_pct": round(((t_units - t_served) / t_units) * 100, 1),
            "population": t_pop,
            "hospitals": t_hosp,
            "phfr_per_10k": round((10000.0 * t_hosp) / t_pop, 2) if t_pop > 0 else 0.0,
            "persons_per_hospital": round(t_pop / t_hosp) if t_hosp > 0 else None,
            "pop_weighted_road_km": round(t_pw_road, 2),
        })
    assert sum(r["hospitals"] for r in taluk_rows) == total_hosp, "Taluk hospital sum mismatch!"
    taluk_rows.sort(key=lambda r: r["served_pct"], reverse=True)

    # Inter-taluk CV (%) — matches Haq et al. (2025) Sec 2.3.4 (sample SD, ddof=1)
    cv_rows = [
        cv_stat([r["hospitals"] for r in taluk_rows], "Hospitals per taluk", "count"),
        cv_stat([r["phfr_per_10k"] for r in taluk_rows], "Facility ratio (PHFR)", "per 10,000"),
        cv_stat([r["persons_per_hospital"] for r in taluk_rows if r["persons_per_hospital"] is not None], "Persons per hospital", "people"),
        cv_stat([r["served_pct"] for r in taluk_rows], "Served villages share", "%"),
        cv_stat([r["pop_weighted_road_km"] for r in taluk_rows], "Pop-weighted road distance", "km"),
    ]

    # Top/bottom village PHFR among populated units with >=1 hospital
    top_phfr = (
        pop_df[pop_df["served"]]
        .sort_values("phfr_10k", ascending=False)
        .head(5)[["village", "subdistric", "pop", "hospitals_inside", "phfr_10k"]]
        .assign(phfr_10k=lambda d: d["phfr_10k"].round(2))
        .to_dict(orient="records")
    )

    payload = {
        "reference_paper": "Haq et al., Discover Geoscience (2025) 3:135 — https://doi.org/10.1007/s44288-025-00250-2",
        "crs": "EPSG:32643 (WGS 84 / UTM Zone 43N, metres)",
        "ann": ann,
        "district_phfr": {
            "total_hospitals_osm": total_hosp,
            "total_population_census_2011": total_pop,
            "phfr_per_10k": round(district_phfr, 2),
            "persons_per_hospital": round(total_pop / total_hosp),
            "note": "Uses all 240 mapped OSM hospitals (not government-only SC/PHC/CHC/SDH). Paper benchmark: 1 facility per 10,000 people (PHFR >= 1.0).",
        },
        "village_coverage_inside_boundary": {
            "populated_units": int(len(pop_df)),
            "served_units": served_units,
            "underserved_units": underserved_units,
            "served_pct": round((served_units / len(pop_df)) * 100, 1),
            "underserved_pct": round((underserved_units / len(pop_df)) * 100, 1),
            "served_pop": served_pop,
            "underserved_pop": underserved_pop,
            "served_pop_pct": round((served_pop / total_pop) * 100, 1),
            "underserved_pop_pct": round((underserved_pop / total_pop) * 100, 1),
            "note": "Counts whether >=1 OSM hospital sits inside the village/town boundary. Residents of small villages often use nearby town hospitals.",
        },
        "taluk_disparity": taluk_rows,
        "coefficient_of_variation": cv_rows,
        "top_5_village_phfr": top_phfr,
        "limitations": [
            "IPHS norms (SC: 5,000/3,000; PHC: 30,000/20,000; CHC: 120,000/80,000) require official facility-tier tags (SC/PHC/CHC/SDH/DH), which OSM amenity=hospital does not reliably provide.",
            "Palayamkottai taluk shows 88 hospitals (high PHFR) because the Palayamkottai half of Tirunelveli M Corp polygon holds 85 city hospitals while its population (473,637) is recorded in Tirunelveli taluk in the SOI file.",
            "Sample standard deviation (ddof=1) is used for inter-taluk CV (%) across 5 taluks.",
        ],
    }

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)

    print("=== 1. AVERAGE NEAREST NEIGHBOR (ANN) ===")
    print(f"  N={ann['n_facilities']} | Area={ann['study_area_km2']} km2 | Obs={ann['observed_mean_m']} m | Exp={ann['expected_mean_m']} m")
    print(f"  NNR={ann['nn_ratio']} | z={ann['z_score']} | p={ann['p_value_display']} -> {ann['pattern']} ({ann['significance']})")

    print("\n=== 2. DISTRICT PHFR (PER 10,000 PEOPLE) ===")
    print(f"  {total_hosp} hospitals / {total_pop:,} people -> PHFR = {district_phfr:.2f} per 10,000 ({round(total_pop/total_hosp):,} persons/hospital)")

    print("\n=== 3. SERVED vs UNDERSERVED VILLAGES (POPULATED = 275) ===")
    print(f"  Served (>=1 hosp inside):    {served_units}/{len(pop_df)} ({served_units/len(pop_df)*100:.1f}%) | {served_pop:,} people ({served_pop/total_pop*100:.1f}%)")
    print(f"  Underserved (0 hosp inside): {underserved_units}/{len(pop_df)} ({underserved_units/len(pop_df)*100:.1f}%) | {underserved_pop:,} people ({underserved_pop/total_pop*100:.1f}%)")

    print("\n=== 4. TALUK DISPARITY TABLE ===")
    for r in taluk_rows:
        print(f"  {r['taluk']:<14} served={r['served_units']:>2}/{r['populated_units']:<2} ({r['served_pct']:>4.1f}%) | hosp={r['hospitals']:>2} | PHFR={r['phfr_per_10k']:>5.2f} | pop/hosp={r['persons_per_hospital']:>6,} | road={r['pop_weighted_road_km']:.2f} km")

    print("\n=== 5. INTER-TALUK COEFFICIENT OF VARIATION (CV %) ===")
    for c in cv_rows:
        print(f"  {c['indicator']:<28} mean={c['mean']:>8.2f} sd={c['std_dev']:>8.2f} CV={c['cv_pct']:>6.2f}% ({c['disparity_level']})")

    print("\nSaved:", OUT_JSON)


if __name__ == "__main__":
    main()
