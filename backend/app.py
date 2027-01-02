from flask import Flask, jsonify, request
from flask_cors import CORS
import geopandas as gpd
import json
import numpy as np
import os
import rasterio
from rasterio.warp import transform as warp_transform

app = Flask(__name__)
CORS(app)

# Base directory
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# Hospital GeoPackage
HOSPITAL_FILE = os.path.join(
    BASE_DIR,
    "..",
    "gis-data",
    "hospitals_clean.gpkg"
)

# Road GeoPackage
ROAD_FILE = os.path.join(
    BASE_DIR,
    "..",
    "gis-data",
    "roads_utm.gpkg"
)

# QGIS Raster Layers (EPSG:32643)
ACCESS_CLASS_FILE = os.path.join(BASE_DIR, "..", "gis-data", "access_class.tif")
ACCESS_SCORE_FILE = os.path.join(BASE_DIR, "..", "gis-data", "accessibility_final.tif")
DIST_HOSPITAL_FILE = os.path.join(BASE_DIR, "..", "gis-data", "dist_hospital_final.tif")
DIST_ROAD_FILE = os.path.join(BASE_DIR, "..", "gis-data", "dist_road.tif")

# Analyzed Village Datasets (Steps 3-5)
VILLAGES_PRIORITY_FILE = os.path.join(BASE_DIR, "..", "gis-data", "tirunelveli_villages_priority.gpkg")
COVERAGE_SUMMARY_FILE = os.path.join(BASE_DIR, "..", "gis-data", "coverage_summary.json")
NETWORK_SUMMARY_FILE = os.path.join(BASE_DIR, "..", "gis-data", "network_summary.json")
PRIORITY_WORKERS_FILE = os.path.join(BASE_DIR, "..", "gis-data", "priority_and_workers_summary.json")
PAPER_METRICS_FILE = os.path.join(BASE_DIR, "..", "gis-data", "paper_metrics_summary.json")

CLASS_META = {
    1: ("Very High", "#0f7b1f"),
    2: ("High", "#44ff16"),
    3: ("Moderate", "#ffeb00"),
    4: ("Low", "#ff9b00"),
    5: ("Very Low", "#ff2d2d"),
}


def _sample_raster(path, x, y):
    """Return a valid float pixel value at projected (x, y), or None if out-of-bounds/nodata."""
    if not os.path.exists(path):
        return None
    with rasterio.open(path) as src:
        b = src.bounds
        if not (b.left <= x <= b.right and b.bottom <= y <= b.top):
            return None
        row, col = src.index(x, y)
        if not (0 <= row < src.height and 0 <= col < src.width):
            return None
        val = float(src.read(1)[row, col])
        nodata = src.nodata
        if np.isnan(val) or abs(val) > 1e20:
            return None
        if nodata is not None and np.isclose(val, float(nodata)):
            return None
        return val


@app.route("/")
def home():
    return jsonify({
        "message": "Infrastructure Structure Manager API is running"
    })


# Lightweight summary API for dashboard KPI cards
@app.route("/api/summary")
def get_summary():
    try:
        hospital_count = 0
        if os.path.exists(HOSPITAL_FILE):
            hospital_count = len(gpd.read_file(HOSPITAL_FILE))

        road_total_km = 0.0
        lengths_km = {}
        if os.path.exists(ROAD_FILE):
            roads = gpd.read_file(ROAD_FILE).to_crs(epsg=32643)
            lengths = (roads.length / 1000).groupby(roads["highway"]).sum()
            road_total_km = round(float(lengths.sum()), 1)
            lengths_km = {key: round(float(value), 1) for key, value in lengths.items()}

        return jsonify({
            "hospital_count": hospital_count,
            "road_total_km": road_total_km,
            "lengths_km": lengths_km
        })

    except Exception as error:
        return jsonify({"error": str(error)}), 500


# Hospital API
@app.route("/api/hospitals")
def get_hospitals():
    try:
        if not os.path.exists(HOSPITAL_FILE):
            return jsonify({
                "error": "Hospital data file not found",
                "file_path": HOSPITAL_FILE
            }), 404

        hospitals = gpd.read_file(HOSPITAL_FILE).to_crs(epsg=4326)

        # Keep only what the frontend uses
        hospitals = hospitals[["name", "geometry"]].fillna({"name": ""})

        return jsonify(hospitals.__geo_interface__)

    except Exception as error:
        return jsonify({"error": str(error)}), 500


# Road API
@app.route("/api/roads")
def get_roads():
    try:
        if not os.path.exists(ROAD_FILE):
            return jsonify({"error": "Road data file not found"}), 404

        # UTM 43N, so lengths are in metres
        roads = gpd.read_file(ROAD_FILE).to_crs(epsg=32643)

        # Length of each road type in km
        lengths = (roads.length / 1000).groupby(roads["highway"]).sum()

        # Keep only what the map needs
        roads = roads[["highway", "name", "geometry"]].fillna({"highway": "", "name": ""})
        roads["geometry"] = roads.geometry.simplify(20)

        return jsonify({
            "total_km": round(float(lengths.sum()), 1),
            "lengths_km": {key: round(float(value), 1) for key, value in lengths.items()},
            "roads": roads.to_crs(epsg=4326).__geo_interface__
        })

    except Exception as error:
        return jsonify({"error": str(error)}), 500


# Accessibility API (sends exactly what Accessibility.jsx reads)
@app.route("/api/accessibility")
def get_accessibility():
    try:
        if not os.path.exists(ACCESS_CLASS_FILE):
            return jsonify({"error": "access_class.tif not found"}), 404

        with rasterio.open(ACCESS_CLASS_FILE) as src:
            data = src.read(1)
            cell_km2 = abs(src.res[0] * src.res[1]) / 1_000_000

        areas = {code: int((data == code).sum()) * cell_km2 for code in CLASS_META}
        total = sum(areas.values())

        classes = [{"name": name, "colour": colour,
                    "area": round(areas[code], 2),
                    "share": round(areas[code] / total * 100, 1)}
                   for code, (name, colour) in CLASS_META.items()]

        # Distance to nearest hospital, counted only inside the district
        distance_stats = None
        if os.path.exists(DIST_HOSPITAL_FILE):
            with rasterio.open(DIST_HOSPITAL_FILE) as src:
                dist = src.read(1, masked=True)
            values = np.ma.masked_invalid(dist)
            if values.shape == data.shape:
                values = np.ma.masked_where(~np.isin(data, list(CLASS_META)), values)
            km = values.compressed() / 1000
            km = km[(km >= 0) & (km < 1000)]
            if km.size:
                distance_stats = {"min_km": round(float(km.min()), 2),
                                  "mean_km": round(float(km.mean()), 2),
                                  "max_km": round(float(km.max()), 2)}

        return jsonify({"total_km2": round(total, 2),
                        "classes": classes,
                        "distance_stats": distance_stats})

    except Exception as error:
        return jsonify({"error": str(error)}), 500


# Point Inspector API: click anywhere on the map to sample raster values
@app.route("/api/point-info")
def get_point_info():
    lat_raw = request.args.get("lat")
    lng_raw = request.args.get("lng")
    try:
        lat = float(lat_raw)
        lng = float(lng_raw)
    except (TypeError, ValueError):
        return jsonify({"error": "Provide numeric lat and lng query parameters"}), 400

    try:
        xs, ys = warp_transform("EPSG:4326", "EPSG:32643", [lng], [lat])
        x, y = xs[0], ys[0]

        cls_val = _sample_raster(ACCESS_CLASS_FILE, x, y)
        score_val = _sample_raster(ACCESS_SCORE_FILE, x, y)
        dist_val = _sample_raster(DIST_HOSPITAL_FILE, x, y)
        road_val = _sample_raster(DIST_ROAD_FILE, x, y)

        if cls_val is None:
            return jsonify({
                "lat": round(lat, 5),
                "lng": round(lng, 5),
                "inside_district": False,
                "message": "Clicked point is outside Tirunelveli District raster coverage."
            })

        code = int(round(cls_val))
        name, colour = CLASS_META.get(code, ("Unknown", "#64748b"))

        # Exact Priority Areas rule (matches Priority.jsx & gap.png)
        priority_tier = "Not a gap area"
        priority_colour = "#16a34a"
        if road_val is not None:
            if code == 5 and road_val > 2000:
                priority_tier = "High priority"
                priority_colour = "#b91c1c"
            elif (code == 5 and road_val <= 2000) or (code == 4 and road_val > 2000):
                priority_tier = "Medium priority"
                priority_colour = "#ea580c"
            elif code == 4 and road_val <= 2000:
                priority_tier = "Low priority"
                priority_colour = "#eab308"

        return jsonify({
            "lat": round(lat, 5),
            "lng": round(lng, 5),
            "inside_district": True,
            "class_code": code,
            "class_name": name,
            "class_colour": colour,
            "score": round(score_val, 2) if score_val is not None else None,
            "distance_km": round(dist_val / 1000, 2) if dist_val is not None else None,
            "road_dist_km": round(road_val / 1000, 2) if road_val is not None else None,
            "priority_tier": priority_tier,
            "priority_colour": priority_colour
        })

    except Exception as error:
        return jsonify({"error": str(error)}), 500


# Village-level Analysis Summary API (Coverage + Road Network + Workers + Priority)
@app.route("/api/village-analysis")
def get_village_analysis():
    try:
        payload = {}
        for key, path in [
            ("coverage", COVERAGE_SUMMARY_FILE),
            ("network", NETWORK_SUMMARY_FILE),
            ("priority_workers", PRIORITY_WORKERS_FILE),
        ]:
            if not os.path.exists(path):
                return jsonify({"error": f"Missing analysis file: {os.path.basename(path)}"}), 404
            with open(path, "r", encoding="utf-8") as f:
                payload[key] = json.load(f)
        return jsonify(payload)
    except Exception as error:
        return jsonify({"error": str(error)}), 500


# Simplified Village Polygons GeoJSON API (EPSG:4326)
@app.route("/api/villages")
def get_villages():
    try:
        if not os.path.exists(VILLAGES_PRIORITY_FILE):
            return jsonify({"error": "Village analysis GeoPackage not found"}), 404

        gdf = gpd.read_file(VILLAGES_PRIORITY_FILE)
        keep_cols = [
            "village", "subdistric", "total_urban_rural", "pop", "area_km2",
            "pop_density", "hospitals_inside", "nearest_hosp_km", "nearest_hosp_name",
            "network_hosp_km", "network_hosp_name", "detour_ratio",
            "village_to_road_km", "main_road_km", "road_density_km_km2",
            "poor_road_access", "priority_score", "priority_level", "geometry",
        ]
        gdf = gdf[[c for c in keep_cols if c in gdf.columns]].copy()

        # Simplify geometry slightly in metres (EPSG:32643) for fast web rendering
        gdf["geometry"] = gdf.geometry.simplify(50, preserve_topology=True)

        # Ensure strict JSON (no NaN/null strings)
        str_cols = ["village", "subdistric", "total_urban_rural", "nearest_hosp_name", "network_hosp_name", "priority_level"]
        for c in str_cols:
            if c in gdf.columns:
                gdf[c] = gdf[c].fillna("").astype(str)
        if "poor_road_access" in gdf.columns:
            gdf["poor_road_access"] = gdf["poor_road_access"].fillna(False).astype(bool)
        num_cols = [c for c in gdf.columns if c not in str_cols + ["poor_road_access", "geometry"]]
        for c in num_cols:
            gdf[c] = gdf[c].fillna(0)

        return jsonify(gdf.to_crs(epsg=4326).__geo_interface__)
    except Exception as error:
        return jsonify({"error": str(error)}), 500


# Base research paper spatial statistics API (ANN, PHFR, Served %, CV %)
@app.route("/api/paper-metrics")
def get_paper_metrics():
    try:
        if not os.path.exists(PAPER_METRICS_FILE):
            return jsonify({"error": "Paper metrics summary not found"}), 404
        with open(PAPER_METRICS_FILE, "r", encoding="utf-8") as f:
            return jsonify(json.load(f))
    except Exception as error:
        return jsonify({"error": str(error)}), 500

if __name__ == "__main__":
    app.run(
        host="127.0.0.1",
        port=5000,
        debug=True
    )