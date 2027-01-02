# Infrastructure Structure Manager (`Infrastructure360`)

Hospital, road-network, population, and healthcare accessibility gap analysis dashboard for **Tirunelveli District, Tamil Nadu, India** (CSE Final-Year Project 2026–2027).

## Project Structure

```text
Infrastructure-Structure-Manager/
├── backend/
│   ├── app.py                          # Flask + GeoPandas + Rasterio REST API (7 endpoints)
│   ├── analyze_villages.py             # Step 3: Density, straight-line distance & buffer coverage
│   ├── analyze_road_network.py         # Step 4: Multi-source Dijkstra road-network routing
│   ├── analyze_priority_and_workers.py # Step 5: Census 2011 PCA workers & 3-factor gap scoring
│   ├── schema.sql                      # MySQL schema for storing analyzed results
│   ├── load_mysql.py                   # Optional MySQL loader script (uses env vars)
│   └── requirements.txt                # Pinned Python dependencies
├── frontend/
│   ├── public/                         # Boundary GeoJSON, hospital fallback & QGIS overlay PNGs
│   └── src/                            # App, Login, Hospitals, Roads, Accessibility,
│                                       # VillageAnalysis, Priority, Reports, BarChart
├── gis-data/                           # QGIS project, GeoPackages, rasters & summary JSONs
└── documentation/
    ├── METHODOLOGY_AND_VIVA.md         # Full methodology, verified tables & viva Q&A
    ├── map_accessibility.png
    └── map_distance.png
```

## Key Verified Results (Post-2019 Tirunelveli District)

- **District boundary:** `3,892.47 km²` (`EPSG:32643` / UTM Zone 43N)
- **Villages & Urban Towns (Survey of India / NWIC, Census 2011 attributes):** `293` units (`263` Rural, `30` Urban; `275` populated, `18` uninhabited/forest), **`1,692,296`** people, `443,429` households, avg density **`434.9 / km²`**
- **Hospitals (OpenStreetMap):** `240` facilities (`240 / 240` matched inside village polygons)
- **Main roads (OpenStreetMap):** `2,450.4 km` (`40,917` nodes, `41,434` edges, `99.45%` connected main component)
- **Nearest Hospital Distance (275 populated units):**
  - Straight-line: min `0.04 km`, mean `3.61 km`, pop-weighted **`2.37 km`**, max `12.06 km`
  - Actual road network: min `0.09 km`, mean `5.76 km`, pop-weighted **`3.80 km`**, max **`16.81 km`** (mean detour **`1.67×`**)
- **Coverage (`zero double counting`):**
  - `1 km`: `5.74%` by road (`14.71%` straight-line)
  - `3 km`: `55.34%` by road (`73.50%` straight-line)
  - `5 km`: **`72.61%`** by road (`89.91%` straight-line) — `463,585` people `> 5 km` by road
  - `10 km`: **`92.99%`** by road (`99.49%` straight-line) — `118,693` people `> 10 km` by road
- **Priority Tiers (Equal-weight 3-factor min-max score: log density, road-network distance to hospital, distance to nearest main road):**
  - High Priority: `92` units (`837,932` people, avg road dist **`8.67 km`**)
  - Medium Priority: `91` units (`337,005` people, avg road dist `5.21 km`)
  - Low Priority: `92` units (`517,359` people, avg road dist **`3.39 km`**)
- **Working Population (Census 2011 PCA — *pre-2019 undivided Tirunelveli, `3,077,233` people, incl. Tenkasi*):**
  - Total workers: `1,436,454` (`46.68%` WPR) — Rural `50.94%`, Urban `42.32%`
  - Cultivators `115,715` | Agri Labourers `379,763` | Household Industry `239,664` | Other Workers `701,312`

See [documentation/METHODOLOGY_AND_VIVA.md](documentation/METHODOLOGY_AND_VIVA.md) for full methodology, caveats, and viva Q&A.

## Running Locally

### 1. Backend API (Flask)

```powershell
cd backend
pip install -r requirements.txt
python app.py
```

Runs at `http://127.0.0.1:5000`:
- `GET /` — Health check
- `GET /api/summary` — Lightweight KPI counts and road length totals
- `GET /api/hospitals` — Hospital GeoJSON (`EPSG:4326`, `name` + geometry)
- `GET /api/roads` — Road lengths (`EPSG:32643`) and simplified GeoJSON (`EPSG:4326`)
- `GET /api/accessibility` — Live raster class areas and hospital distance stats (`rasterio`)
- `GET /api/point-info?lat=...&lng=...` — Exact raster class, score & distance at any clicked map point
- `GET /api/village-analysis` — Combined verified village coverage, road-network, worker & priority JSON
- `GET /api/villages` — Simplified village polygons GeoJSON (`EPSG:4326`, `293` features)

### 2. Frontend Dashboard (React + Vite)

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Runs at `http://localhost:5173`. (On Windows PowerShell where `npm.ps1` may be restricted, use `npm.cmd`.)

> Optional: Set `VITE_API_URL` in `frontend/.env.local` if the Flask API runs on a different host/port.

### 3. Re-running the Analysis Pipeline (Optional)

```powershell
python backend/analyze_villages.py
python backend/analyze_road_network.py
python backend/analyze_priority_and_workers.py
```

### 4. Loading Results into MySQL (Optional)

```powershell
pip install mysql-connector-python
$env:MYSQL_HOST="127.0.0.1"; $env:MYSQL_USER="root"; $env:MYSQL_PASSWORD="your_password"; $env:MYSQL_DB="infrastructure_db"
python backend/load_mysql.py
```

### Demo Login

`Login.jsx` uses a client-side demo check (`admin` / `admin123`) stored in `sessionStorage`. It is intended strictly for academic demo use, not production authentication.
