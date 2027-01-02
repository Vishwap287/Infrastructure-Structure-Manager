"""
Optional MySQL loader for Infrastructure Structure Manager.
Reads analyzed GeoPackages and JSON summaries from gis-data/ and loads them
into MySQL using backend/schema.sql.

Credentials are read from environment variables (never hardcoded):
  MYSQL_HOST     (default: 127.0.0.1)
  MYSQL_PORT     (default: 3306)
  MYSQL_USER     (default: root)
  MYSQL_PASSWORD (required)
  MYSQL_DB       (default: infrastructure_db)

Usage:
  pip install mysql-connector-python
  python backend/load_mysql.py
"""

import getpass
import json
import os
import sys

import geopandas as gpd

try:
    import mysql.connector
except ImportError:
    print("Missing dependency: install with `pip install mysql-connector-python`", file=sys.stderr)
    sys.exit(1)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
GIS_DIR = os.path.join(BASE_DIR, "..", "gis-data")
SCHEMA_FILE = os.path.join(BASE_DIR, "schema.sql")


def run_schema(cursor):
    with open(SCHEMA_FILE, "r", encoding="utf-8") as f:
        sql = f.read()
    for stmt in sql.split(";"):
        stmt = stmt.strip()
        if stmt:
            cursor.execute(stmt)


def main():
    password = os.environ.get("MYSQL_PASSWORD") or getpass.getpass("MySQL root password (hidden): ")
    if not password:
        print("MySQL password cannot be empty.", file=sys.stderr)
        sys.exit(1)

    conn = mysql.connector.connect(
        host=os.environ.get("MYSQL_HOST", "127.0.0.1"),
        port=int(os.environ.get("MYSQL_PORT", "3306")),
        user=os.environ.get("MYSQL_USER", "root"),
        password=password,
    )
    cursor = conn.cursor()
    run_schema(cursor)

    db_name = os.environ.get("MYSQL_DB", "infrastructure_db")
    cursor.execute(f"USE `{db_name}`")

    # 1. Hospitals
    hospitals = gpd.read_file(os.path.join(GIS_DIR, "hospitals_clean.gpkg")).to_crs(epsg=4326)
    cursor.execute("TRUNCATE TABLE hospitals")
    hosp_rows = [
        (
            str(row["name"]) if row["name"] else "Unnamed hospital",
            round(float(row.geometry.y), 6),
            round(float(row.geometry.x), 6),
        )
        for _, row in hospitals.iterrows()
    ]
    cursor.executemany(
        "INSERT INTO hospitals (name, latitude, longitude) VALUES (%s, %s, %s)",
        hosp_rows,
    )

    # 2. Villages
    villages = gpd.read_file(os.path.join(GIS_DIR, "tirunelveli_villages_priority.gpkg"))
    cursor.execute("TRUNCATE TABLE villages")
    vil_rows = []
    for _, r in villages.iterrows():
        vil_rows.append((
            str(r["village"] or ""),
            str(r["vlcode"] or ""),
            str(r["subdistric"] or ""),
            str(r["total_urban_rural"] or ""),
            int(r["pop"] or 0),
            int(r["households"] or 0),
            float(r["area_km2"] or 0),
            float(r["pop_density"] or 0),
            int(r["hospitals_inside"] or 0),
            float(r["nearest_hosp_km"] or 0),
            str(r["nearest_hosp_name"] or ""),
            float(r["network_hosp_km"] or 0),
            str(r["network_hosp_name"] or ""),
            float(r["detour_ratio"] or 1),
            float(r["village_to_road_km"] or 0),
            float(r["main_road_km"] or 0),
            float(r["road_density_km_km2"] or 0),
            bool(r["poor_road_access"]) if r["poor_road_access"] is not None else False,
            float(r["priority_score"] or 0),
            str(r["priority_level"] or ""),
        ))
    cursor.executemany(
        """INSERT INTO villages (
            village, vlcode, taluk, area_type, population, households, area_km2, pop_density,
            hospitals_inside, nearest_hosp_km, nearest_hosp_name, network_hosp_km,
            network_hosp_name, detour_ratio, village_to_road_km, main_road_km,
            road_density_km_km2, poor_road_access, priority_score, priority_level
        ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
        vil_rows,
    )

    # 3. Hospital Coverage
    with open(os.path.join(GIS_DIR, "network_summary.json"), "r", encoding="utf-8") as f:
        net_sum = json.load(f)
    cursor.execute("TRUNCATE TABLE hospital_coverage")
    cov_rows = [
        (
            int(c["radius_km"]),
            int(c["network_covered_pop"]),
            int(c["network_not_covered_pop"]),
            float(c["network_covered_pct"]),
            float(c["network_not_covered_pct"]),
            int(c["network_covered_units"]),
            int(c["network_not_covered_units"]),
            float(c["straight_line_covered_pct"]),
        )
        for c in net_sum["coverage_comparison"]
    ]
    cursor.executemany(
        """INSERT INTO hospital_coverage (
            radius_km, road_covered_pop, road_not_covered_pop, road_covered_pct,
            road_not_covered_pct, road_covered_units, road_not_covered_units,
            straight_line_covered_pct
        ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)""",
        cov_rows,
    )

    # 4. Census 2011 Workers (pre-2019 undivided Tirunelveli)
    with open(os.path.join(GIS_DIR, "priority_and_workers_summary.json"), "r", encoding="utf-8") as f:
        pw_sum = json.load(f)
    cursor.execute("TRUNCATE TABLE census_2011_workers_undivided")
    wk_rows = [
        (
            str(s["segment"]),
            float(s["area_km2_pre2019"]),
            int(s["total_population"]),
            int(s["total_workers"]),
            float(s["work_participation_pct"]),
            int(s["main_workers"]),
            int(s["marginal_workers"]),
            int(s["non_workers"]),
            int(s["cultivators"]),
            int(s["agricultural_labourers"]),
            int(s["household_industry"]),
            int(s["other_workers"]),
        )
        for s in pw_sum["working_population_pca_2011"]["segments"]
    ]
    cursor.executemany(
        """INSERT INTO census_2011_workers_undivided (
            segment, area_km2_pre2019, total_population, total_workers,
            work_participation_pct, main_workers, marginal_workers, non_workers,
            cultivators, agricultural_labourers, household_industry, other_workers
        ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
        wk_rows,
    )

    # 5. Base Paper Metrics: Taluk Disparity & Inter-Taluk CV (%)
    paper_path = os.path.join(GIS_DIR, "paper_metrics_summary.json")
    t_rows = []
    cv_rows = []
    if os.path.exists(paper_path):
        with open(paper_path, "r", encoding="utf-8") as f:
            pm = json.load(f)

        cursor.execute("TRUNCATE TABLE taluk_disparity")
        t_rows = [
            (
                str(t["taluk"]),
                int(t["populated_units"]),
                int(t["served_units"]),
                int(t["underserved_units"]),
                float(t["served_pct"]),
                float(t["underserved_pct"]),
                int(t["population"]),
                int(t["hospitals"]),
                float(t["phfr_per_10k"]),
                int(t["persons_per_hospital"]) if t["persons_per_hospital"] is not None else None,
                float(t["pop_weighted_road_km"]),
            )
            for t in pm["taluk_disparity"]
        ]
        cursor.executemany(
            """INSERT INTO taluk_disparity (
                taluk, populated_units, served_units, underserved_units,
                served_pct, underserved_pct, population, hospitals,
                phfr_per_10k, persons_per_hospital, pop_weighted_road_km
            ) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            t_rows,
        )

        cursor.execute("TRUNCATE TABLE spatial_disparity_cv")
        cv_rows = [
            (
                str(c["indicator"]),
                str(c["unit"]),
                float(c["mean"]),
                float(c["std_dev"]),
                float(c["cv_pct"]),
                str(c["disparity_level"]),
            )
            for c in pm["coefficient_of_variation"]
        ]
        cursor.executemany(
            """INSERT INTO spatial_disparity_cv (
                indicator, unit, mean_value, std_dev, cv_pct, disparity_level
            ) VALUES (%s,%s,%s,%s,%s,%s)""",
            cv_rows,
        )

    conn.commit()
    print(
        f"Loaded {len(hosp_rows)} hospitals, {len(vil_rows)} villages, "
        f"{len(cov_rows)} coverage bands, {len(wk_rows)} PCA segments, "
        f"{len(t_rows)} taluks, {len(cv_rows)} CV metrics into `{db_name}`."
    )
    cursor.close()
    conn.close()


if __name__ == "__main__":
    main()
