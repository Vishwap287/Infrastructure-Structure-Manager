"""
Step 5 Analysis:
1. Official Working Population Summary from Census of India 2011 PCA
   (gis-data/tn_census2011_district_pca.csv, District 628 - Tirunelveli).
   CLEARLY LABELLED as pre-2019 undivided district (includes Tenkasi).
   Does NOT fabricate village-level worker counts.

2. Transparent Healthcare Infrastructure Gap Priority Scoring (275 populated units,
   post-2019 Tirunelveli boundary, tirunelveli_villages_network.gpkg):
   - Uses equal-weight min-max normalization (0 to 1) across 3 non-redundant factors:
       (a) log1p(pop_density)  — demand intensity (avoids double-counting pop + density)
       (b) network_hosp_km     — road-network distance to nearest hospital
       (c) village_to_road_km  — distance to nearest main road (road connectivity gap)
     Composite Gap Score = (100 / 3) * (a + b + c)  [Range: 0 to 100, equal weights: 33.3% each]
   - Classification (transparent percentile tertiles on populated units):
       High Priority:   >= 66.7th percentile
       Medium Priority: 33.3rd to < 66.7th percentile
       Low Priority:    < 33.3rd percentile
   - Uninhabited / zero-population forest units (18) are excluded from priority ranking
     and marked "Uninhabited / No Pop Data".

Outputs (does NOT overwrite any existing file):
- gis-data/tirunelveli_villages_priority.gpkg
- gis-data/priority_and_workers_summary.json
"""

import json
import os

import geopandas as gpd
import numpy as np
import pandas as pd

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GIS_DIR = os.path.join(BASE_DIR, "..", "gis-data")

VILLAGES_NET_PATH = os.path.join(GIS_DIR, "tirunelveli_villages_network.gpkg")
PCA_CSV_PATH = os.path.join(GIS_DIR, "tn_census2011_district_pca.csv")

OUT_GPKG = os.path.join(GIS_DIR, "tirunelveli_villages_priority.gpkg")
OUT_JSON = os.path.join(GIS_DIR, "priority_and_workers_summary.json")


def minmax(series):
    arr = series.astype(float).values
    lo, hi = float(arr.min()), float(arr.max())
    if hi <= lo:
        return np.zeros_like(arr)
    return (arr - lo) / (hi - lo)


PCA_COLUMNS = [
    "State", "District", "Level", "Name", "TRU", "TRU1", "No_HH", "TOT_P", "TOT_M", "TOT_F",
    "P_06", "M_06", "F_06", "P_SC", "M_SC", "F_SC", "P_ST", "M_ST", "F_ST",
    "P_LIT", "M_LIT", "F_LIT", "P_ILL", "M_ILL", "F_ILL",
    "TOT_WORK_P", "TOT_WORK_M", "TOT_WORK_F",
    "MAINWORK_P", "MAINWORK_M", "MAINWORK_F",
    "MAIN_CL_P", "MAIN_CL_M", "MAIN_CL_F",
    "MAIN_AL_P", "MAIN_AL_M", "MAIN_AL_F",
    "MAIN_HH_P", "MAIN_HH_M", "MAIN_HH_F",
    "MAIN_OT_P", "MAIN_OT_M", "MAIN_OT_F",
    "MARGWORK_P", "MARGWORK_M", "MARGWORK_F",
    "MARG_CL_P", "MARG_CL_M", "MARG_CL_F",
    "MARG_AL_P", "MARG_AL_M", "MARG_AL_F",
    "MARG_HH_P", "MARG_HH_M", "MARG_HH_F",
    "MARG_OT_P", "MARG_OT_M", "MARG_OT_F",
    "MARGWORK_3_6_P", "MARGWORK_3_6_M", "MARGWORK_3_6_F",
    "MARG_CL_3_6_P", "MARG_CL_3_6_M", "MARG_CL_3_6_F",
    "MARG_AL_3_6_P", "MARG_AL_3_6_M", "MARG_AL_3_6_F",
    "MARG_HH_3_6_P", "MARG_HH_3_6_M", "MARG_HH_3_6_F",
    "MARG_OT_3_6_P", "MARG_OT_3_6_M", "MARG_OT_3_6_F",
    "MARGWORK_0_3_P", "MARGWORK_0_3_M", "MARGWORK_0_3_F",
    "MARG_CL_0_3_P", "MARG_CL_0_3_M", "MARG_CL_0_3_F",
    "MARG_AL_0_3_P", "MARG_AL_0_3_M", "MARG_AL_0_3_F",
    "MARG_HH_0_3_P", "MARG_HH_0_3_M", "MARG_HH_0_3_F",
    "MARG_OT_0_3_P", "MARG_OT_0_3_M", "MARG_OT_0_3_F",
    "NON_WORK_P", "NON_WORK_M", "NON_WORK_F",
]


def extract_pca_workers():
    df = pd.read_csv(PCA_CSV_PATH, header=None, names=PCA_COLUMNS)
    sub = df[(df["District"].astype(str).str.zfill(3) == "628") & (df["Level"] == "DISTRICT")]
    rows = []
    for _, r in sub.iterrows():
        tot_p = int(r["TOT_P"])
        tot_work = int(r["TOT_WORK_P"])
        main_work = int(r["MAINWORK_P"])
        marg_work = int(r["MARGWORK_P"])
        non_work = int(r["NON_WORK_P"])

        cl_total = int(r["MAIN_CL_P"]) + int(r["MARG_CL_P"])
        al_total = int(r["MAIN_AL_P"]) + int(r["MARG_AL_P"])
        hh_total = int(r["MAIN_HH_P"]) + int(r["MARG_HH_P"])
        ot_total = int(r["MAIN_OT_P"]) + int(r["MARG_OT_P"])

        # Sanity checks against official totals
        assert main_work + marg_work == tot_work, "Main + Marginal != Total Workers!"
        assert tot_work + non_work == tot_p, "Workers + Non-workers != Total Pop!"
        assert cl_total + al_total + hh_total + ot_total == tot_work, "Occupation sum != Total Workers!"

        rows.append({
            "segment": str(r["TRU"]),
            "area_km2_pre2019": float(r["TRU1"]),
            "total_population": tot_p,
            "total_workers": tot_work,
            "work_participation_pct": round((tot_work / tot_p) * 100, 2),
            "main_workers": main_work,
            "marginal_workers": marg_work,
            "non_workers": non_work,
            "cultivators": cl_total,
            "cultivators_pct_of_workers": round((cl_total / tot_work) * 100, 2),
            "agricultural_labourers": al_total,
            "agri_labourers_pct_of_workers": round((al_total / tot_work) * 100, 2),
            "household_industry": hh_total,
            "hh_industry_pct_of_workers": round((hh_total / tot_work) * 100, 2),
            "other_workers": ot_total,
            "other_workers_pct_of_workers": round((ot_total / tot_work) * 100, 2),
        })

    return {
        "source": "Census of India 2011 — Primary Census Abstract (PCA), State 33 (Tamil Nadu), District 628 (Tirunelveli)",
        "data_limitation": (
            "District-level PCA is PRE-2019 undivided Tirunelveli (3,077,233 people, 6,693 km2, includes Tenkasi). "
            "Village-level worker/occupation breakdown is NOT included in the SOI boundary GeoJSON; "
            "no village-level worker counts are fabricated."
        ),
        "segments": rows,
    }


def main():
    pca_summary = extract_pca_workers()

    villages = gpd.read_file(VILLAGES_NET_PATH).copy()
    villages["priority_score"] = 0.0
    villages["priority_level"] = "Uninhabited / No Pop Data"

    mask = villages["pop"] > 0
    pop_df = villages[mask].copy()

    n_dens = minmax(np.log1p(pop_df["pop_density"]))
    n_net = minmax(pop_df["network_hosp_km"])
    n_road_gap = minmax(pop_df["village_to_road_km"])

    scores = np.round((100.0 / 3.0) * (n_dens + n_net + n_road_gap), 2)
    p33 = float(np.percentile(scores, 33.333))
    p67 = float(np.percentile(scores, 66.667))

    levels = np.where(
        scores >= p67,
        "High Priority",
        np.where(scores >= p33, "Medium Priority", "Low Priority"),
    )

    villages.loc[mask, "norm_density_log"] = np.round(n_dens, 4)
    villages.loc[mask, "norm_road_dist"] = np.round(n_net, 4)
    villages.loc[mask, "norm_road_gap"] = np.round(n_road_gap, 4)
    villages.loc[mask, "priority_score"] = scores
    villages.loc[mask, "priority_level"] = levels

    villages.to_file(OUT_GPKG, driver="GPKG")

    # Summary by priority level
    pop_after = villages[mask]
    total_pop = int(pop_after["pop"].sum())
    level_rows = []
    for lvl in ["High Priority", "Medium Priority", "Low Priority"]:
        g = pop_after[pop_after["priority_level"] == lvl]
        gp = int(g["pop"].sum())
        level_rows.append({
            "level": lvl,
            "units": int(len(g)),
            "population": gp,
            "population_pct": round((gp / total_pop) * 100, 2),
            "area_km2": round(float(g["area_km2"].sum()), 2),
            "avg_road_dist_km": round(float(g["network_hosp_km"].mean()), 2),
            "avg_score": round(float(g["priority_score"].mean()), 2),
        })

    assert sum(r["population"] for r in level_rows) == total_pop, "Priority pop sum mismatch!"

    cols = [
        "village", "subdistric", "total_urban_rural", "pop", "pop_density",
        "nearest_hosp_km", "network_hosp_km", "village_to_road_km",
        "priority_score", "priority_level", "network_hosp_name"
    ]
    top_15 = pop_after.sort_values("priority_score", ascending=False).head(15)[cols].to_dict(orient="records")

    summary = {
        "working_population_pca_2011": pca_summary,
        "priority_scoring": {
            "method": "Equal-weight min-max normalization (33.3% each): log1p(pop_density), network_hosp_km, village_to_road_km",
            "data_quality_notes": [
                "Tirunelveli M Corp is split across two SOI polygons: one with pop=473,637 & 23 hospitals, and one (Palayamkottai side) with pop=0 & 85 hospitals.",
                "Large town polygons such as Vadakkuvalliyur Tp (42.9 km2, 11 hospitals inside) can show high snap/road distance because the representative point falls away from an OSM main road."
            ],
            "score_range": "0 to 100 (higher = more urgent gap)",
            "thresholds": {
                "low_lt": round(p33, 2),
                "medium_range": [round(p33, 2), round(p67, 2)],
                "high_gte": round(p67, 2),
            },
            "units_scored": int(len(pop_after)),
            "units_excluded_zero_pop": int((~mask).sum()),
            "breakdown": level_rows,
            "top_15_high_priority": top_15,
        },
    }

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)

    print("=== CENSUS 2011 PCA WORKING POPULATION (PRE-2019 UNDIVIDED) ===")
    for s in pca_summary["segments"]:
        print(
            f"  {s['segment']:<6} pop={s['total_population']:>9,} workers={s['total_workers']:>9,} ({s['work_participation_pct']}%) | "
            f"Main={s['main_workers']:>9,} Marg={s['marginal_workers']:>7,} | "
            f"CL={s['cultivators']:,} AL={s['agricultural_labourers']:,} HH={s['household_industry']:,} OT={s['other_workers']:,}"
        )

    print(f"\n=== PRIORITY TIERS (POST-2019, 275 POPULATED UNITS) ===")
    print(f"Cutoffs: Low < {p33:.2f} | Medium {p33:.2f}-{p67:.2f} | High >= {p67:.2f}")
    for r in level_rows:
        print(f"  {r['level']:<16} units={r['units']:>3} pop={r['population']:>9,} ({r['population_pct']:>5.2f}%) area={r['area_km2']:>7.2f} km2 avg_road={r['avg_road_dist_km']:.2f} km avg_score={r['avg_score']:.1f}")

    print("\n=== TOP 15 HIGH PRIORITY VILLAGES / TOWNS ===")
    for r in top_15:
        print(f"  {r['village']:<26} ({r['subdistric']:<13}) pop={r['pop']:>7,} road={r['network_hosp_km']:>5.2f} km gap={r['village_to_road_km']:>4.2f} km score={r['priority_score']:.1f}")

    print("\nSaved:", OUT_GPKG)
    print("Saved:", OUT_JSON)


if __name__ == "__main__":
    main()
