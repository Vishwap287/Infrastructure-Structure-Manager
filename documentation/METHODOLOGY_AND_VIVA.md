# Methodology & Viva Notes

**Project:** Infrastructure Structure Manager (`Infrastructure360`)  
**Study Area:** Tirunelveli District, Tamil Nadu, India (post-2019 boundary, `3,892.47 km²`)  
**Academic Year:** 2026–2027

---

## 1. System Architecture

```mermaid
flowchart LR
    DATA["Sources:<br/>SOI/NWIC Villages (Census 2011)<br/>Census 2011 PCA CSV<br/>OpenStreetMap Hospitals & Roads"] --> PY["Python Analysis Pipeline<br/>(EPSG:32643, GeoPandas, heapq Dijkstra)"]
    QGIS["QGIS 3.44 Rasters<br/>(access_class.tif, dist_hospital_final.tif)"] --> API
    PY --> OUT["Analyzed GeoPackages & JSONs<br/>(tirunelveli_villages_priority.gpkg)"]
    OUT --> API["Flask REST API<br/>(7 endpoints + rasterio)"]
    OUT -. optional .-> DB["MySQL<br/>(schema.sql / load_mysql.py)"]
    API --> UI["React + Vite + Leaflet Dashboard<br/>(Choropleth Maps, Filters, Charts, CSV, Print)"]
```

---

## 2. Data Sources & Years

| Dataset | Source | Year / CRS | Notes |
| --- | --- | --- | --- |
| Village boundaries + population | **Survey of India (SOI)** via National Water Data Portal (`nwdp.nwic.gov.in`) | Census 2011 attributes, `EPSG:7755` → `EPSG:32643` | Filtered strictly to post-2019 Tirunelveli (`293` units, `3,891.29 km²`, `99.97%` match) |
| District working population | **Census of India 2011 PCA** (`tn_census2011_district_pca.csv`, State `33`, District `628`) | 2011 | **Pre-2019 undivided Tirunelveli** (`3,077,233` people, incl. Tenkasi) |
| Hospitals & main roads | **OpenStreetMap** (`hospitals_utm.gpkg`, `roads_utm.gpkg`) | `EPSG:32643` | `240` hospitals; `1,959` main-road segments (`2,450.4 km`) |
| Composite accessibility rasters | **QGIS 3.44** (`access_class.tif`, `accessibility_final.tif`, `dist_hospital_final.tif`) | `EPSG:32643` | ~100 m pixels; equal-weight overlay |
| Population overlay estimates | **WorldPop 2020** *(summary table in Reports/Priority)* | 2020 | **Modelled estimate (`19.19 lakh`)**, separate from Census 2011 |

### Area & Population Reconciliation (Exact Cross-Check)

| Source / Layer | Area (km²) | Population | Type / Scope |
| --- | ---: | ---: | --- |
| `district..gpkg` (OSM outer boundary) | `3,892.47` | — | Vector outer boundary |
| `tirunelveli_villages_priority.gpkg` (293 SOI polygons) | `3,891.29` | **`1,692,296` (`16.92 lakh`)** | **Official Census 2011**, post-2019 Tirunelveli (`-1.18 km²`, `-0.03%` vs OSM border) |
| `dist_hospital_final.tif` (`389,260` px @ 100 m) | `3,892.60` | — | 100 m raster pixel rounding |
| `access_class.tif` (`387,492` px @ ~100.2×100.1 m) | `3,887.90` | **`19.19 lakh`** *(WorldPop 2020)* | **Modelled estimate** (NOT census), raster mask across 4 layers |
| `tn_census2011_district_pca.csv` (District `628`) | `6,693.00` | **`3,077,233` (`30.77 lakh`)** | **Official Census 2011 PCA**, **pre-2019 undivided** (incl. Tenkasi) |

---

## 3. Verified Village-Level Results (`tirunelveli_villages_priority.gpkg`)

### Totals (Post-2019 Tirunelveli)
- **Total units:** `293` (`263` Rural + `30` Urban; `275` populated, `18` uninhabited/forest)
- **Total Population (Census 2011):** **`1,692,296`** (`443,429` households)
- **Average Density:** **`434.9 / km²`**
- **Hospitals matched inside polygons:** **`240 / 240`**

### Straight-Line vs Actual Road-Network Distance (`EPSG:32643`)
| Measure | Straight-Line (Euclidean) | Actual Road Network (Dijkstra) |
| --- | ---: | ---: |
| Minimum | `0.04 km` | `0.09 km` |
| Unweighted Mean | `3.61 km` | **`5.76 km`** |
| **Population-Weighted Mean** | `2.37 km` | **`3.80 km`** |
| Maximum | `12.06 km` | **`16.81 km`** |
| Mean Detour Ratio (`road ÷ straight-line`) | — | **`1.67×`** |

### Coverage Comparison: `1, 3, 5, 10 km` *(Zero Double Counting)*
| Range | Road Covered (People) | Road Covered % | Road Not Covered | Straight-Line % | Units Covered (Road) |
| --- | ---: | ---: | ---: | ---: | ---: |
| **1 km** | `97,145` | `5.74%` | `1,595,151` (`94.26%`) | `14.71%` | `6 / 275` |
| **3 km** | `936,466` | `55.34%` | `755,830` (`44.66%`) | `73.50%` | `58 / 275` |
| **5 km** | **`1,228,711`** | **`72.61%`** | **`463,585` (`27.39%`)** | `89.91%` | `133 / 275` |
| **10 km** | **`1,573,603`** | **`92.99%`** | **`118,693` (`7.01%`)** | `99.49%` | `240 / 275` |

- **Poor road connectivity** (`> 2 km` to nearest main road OR `0 km` main road inside polygon): **`21 / 275` units** (`49,054` people, `2.90%`).
- **Extreme road detours:** `Uganthanpatti` (`5.24 → 15.11 km`, `2.88×`), `Tennirkulam` (`4.08 → 12.21 km`, `2.99×`), `Pudur` (`7.25 → 16.15 km`, `2.23×`).

### Taluk-wise Summary
| Taluk | Units | Population | Area (km²) | Density (/ km²) | Hospitals | Pop-Wtd Dist (SL) | Pop `> 5 km` (SL) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Tirunelveli** | 66 | `642,835` | `566.52` | `1,134.7` | 36 | `1.88 km` | `36,481` |
| **Ambasamudram** | 78 | `428,031` | `1,186.47` | `360.8` | 47 | `1.90 km` | `21,339` |
| **Radhapuram** | 43 | `304,652` | `884.73` | `344.3` | 42 | `2.59 km` | `22,627` |
| **Nanguneri** | 64 | `225,602` | `933.41` | `241.7` | 27 | **`3.82 km`** | **`71,863`** |
| **Palayamkottai** | 42 | `91,176` | `320.16` | `284.8` | 88 | `3.71 km` | `18,448` |

---

## 4. Working Population (Census 2011 PCA — Pre-2019 Undivided District)

| Segment | Population | Total Workers | WPR % | Main | Marginal | Cultivators | Agri Lab. | Household Ind. | Other Workers |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Total** | `3,077,233` | `1,436,454` | `46.68%` | `1,271,407` | `165,047` | `115,715` | `379,763` | `239,664` | `701,312` |
| **Rural** | `1,557,004` | `793,130` | **`50.94%`** | `688,776` | `104,354` | `93,323` | `284,791` | `138,433` | `276,583` |
| **Urban** | `1,520,229` | `643,324` | `42.32%` | `582,631` | `60,693` | `22,392` | `94,972` | `101,231` | `424,729` |

*(No village-wise worker counts were fabricated because the SOI village dataset does not include occupation fields.)*

---

## 5. Transparent Priority Scoring Formula

For the `275` populated units, three **non-redundant, equally weighted** factors (`33.3%` each) are min-max normalized to `[0, 1]`:

$$\text{Score} = \frac{100}{3} \times \Big(\text{norm}(\ln(1+\text{density})) + \text{norm}(\text{network\_hosp\_km}) + \text{norm}(\text{village\_to\_road\_km})\Big)$$

- **High Priority (`≥ 35.67`):** `92` units (`837,932` pop, avg road dist **`8.67 km`**)
- **Medium Priority (`27.98–35.67`):** `91` units (`337,005` pop, avg road dist `5.21 km`)
- **Low Priority (`< 27.98`):** `92` units (`517,359` pop, avg road dist **`3.39 km`**)

---

## 6. Verified Data Quality Caveats & Limitations

1. **`Tirunelveli M Corp` split polygon:** Split across 2 SOI polygons (`pop = 473,637` with `23` hospitals + Palayamkottai half with `pop = 0` and `85` hospitals = **`108` city hospitals total**).
2. **`Vadakkuvalliyur Tp` snap distance:** Large town polygon (`42.9 km²`, `11` hospitals inside) shows high road/snap distance because its representative point sits `2.22 km` away from an OSM main road.
3. **Male/Female totals:** Partially blank for urban rows in the SOI file (`total_population_village` is complete for all `275` populated units).
4. **Main roads only:** `roads_utm.gpkg` excludes local village streets.
5. **Pre-2019 PCA vs post-2019 villages:** District-level Census 2011 PCA includes Tenkasi; village-level `tirunelveli_villages_priority.gpkg` cleanly excludes Tenkasi.
6. **Demo authentication:** `Login.jsx` is a client-side academic demo login.

---

## 7. Key Viva Q&A

**Q1: Why is `5 km` coverage `89.91%` straight-line but only `72.61%` by road?**  
Straight-line distance ignores road bends, junctions, and missing direct links. With a mean detour ratio of **`1.67×`**, `463,585` people (`27.39%`) actually travel more than `5 km` by road even when a hospital looks close as the crow flies.

**Q2: How did you prevent double counting in `1/3/5/10 km` hospital coverage?**  
Every populated village is assigned **once** to its *nearest* hospital (rep-point method), so covered + not-covered always sums to **`1,692,296`**. In Step 3 we also cross-checked using the **dissolved union** of all 240 hospital buffers (`union_all()`), so overlapping circles are merged before intersecting village polygons.

**Q3: Why did you drop `population` from the 4-factor priority formula and keep 3 factors?**  
Including both `population` and `pop_density` double-counted urban size (`50%` weight), falsely ranking `Tirunelveli M Corp` at `#6` even though its road distance is only `1.56 km`. Using 3 equal-weight, non-redundant factors (`log density`, `road-network distance`, `distance to nearest main road`) moved it to rank `#62 / 275`.

**Q4: Why did you build your own Dijkstra router instead of installing `networkx`?**  
Python's built-in `heapq` runs multi-source Dijkstra from all `240` hospital nodes simultaneously in under a second across `40,917` nodes and `41,434` edges — zero extra dependencies and easy to audit.

**Q5: Why use `EPSG:32643` instead of `EPSG:4326`?**  
`EPSG:4326` uses degrees (not metres). `EPSG:32643` (UTM Zone 43N) measures distances and areas directly in metres/km² accurately for Tirunelveli. Results are converted back to `EPSG:4326` only when sent to Leaflet.

---

## 8. Base Paper Statistical Metrics (`Haq et al., Discover Geoscience (2025) 3:135`)

Computed in `backend/analyze_paper_metrics.py` → `gis-data/paper_metrics_summary.json` (`EPSG:32643`):

- **Average Nearest Neighbor (ANN):** `N = 240`, study area `3,892.47 km²`, observed mean **`655.57 m`** vs expected random **`2,013.62 m`**, **`NNR = 0.3256`**, **`z = -19.9882`**, **`p < 0.0001`** → **Strongly Clustered** *(unlike Bathinda's NNR `1.15`, dispersed, which included rural SCs/PHCs)*.
- **Facility Ratio (PHFR per 10,000 people):** District **`1.42`** (`7,051` persons/hospital across all 240 mapped OSM hospitals). Combined `Tirunelveli + Palayamkottai` = `124` hospitals / `734,011` people = `1.69` per `10,000`.
- **Served vs Underserved Villages (`275` populated units):**
  - Served (`≥ 1` hospital inside boundary): **`47 / 275` (`17.1%`)** — `1,013,291` people (`59.9%`)
  - Underserved (`0` hospitals inside boundary): **`228 / 275` (`82.9%`)** — `679,005` people (`40.1%`)
- **Inter-Taluk Coefficient of Variation (`CV %`, sample SD `ddof=1` across 5 taluks):**
  - Hospitals per taluk: **`49.10%`** (High)
  - PHFR per `10,000`: **`138.72%`** (Very High — skewed by `85` city hospitals in the `pop=0` Palayamkottai split polygon)
  - Persons per hospital: **`69.02%`** (Very High)
  - Served villages share: **`72.12%`** (Very High)
  - Pop-weighted road distance: **`33.23%`** (High)
- **Honest IPHS Limitation:** Indian Public Health Standards (SC: 5,000/3,000; PHC: 30,000/20,000; CHC: 120,000/80,000) require government facility-tier classification (`SC/PHC/CHC/SDH/DH`), which OpenStreetMap `amenity=hospital` tags do not reliably provide.
