import { useEffect, useMemo, useState } from 'react'
import { MapContainer, TileLayer, GeoJSON } from 'react-leaflet'
import BarChart from './BarChart.jsx'

const MAP_MODES = [
  { key: 'priority', label: 'Priority Gap' },
  { key: 'served', label: 'Served vs Underserved' },
  { key: 'phfr', label: 'PHFR per 10,000' },
  { key: 'pop', label: 'Population' },
  { key: 'density', label: 'Density' },
  { key: 'road', label: 'Road Distance' },
  { key: 'straight', label: 'Straight-Line Distance' }
]

const LEGENDS = {
  priority: [
    ['#dc2626', 'High Priority'],
    ['#f59e0b', 'Medium Priority'],
    ['#16a34a', 'Low Priority'],
    ['#94a3b8', 'Uninhabited / No Pop']
  ],
  served: [
    ['#16a34a', 'Served (≥1 hospital inside)'],
    ['#dc2626', 'Underserved (0 inside)'],
    ['#cbd5e1', 'Uninhabited / No Pop']
  ],
  phfr: [
    ['#15803d', '5.0+ per 10,000'],
    ['#4ade80', '2.0–5.0 per 10,000'],
    ['#facc15', '1.0–2.0 (meets 1/10k)'],
    ['#f97316', 'Below 1.0 (has hosp)'],
    ['#dc2626', '0.00 (none inside)'],
    ['#e2e8f0', 'Uninhabited / No Pop']
  ],
  pop: [
    ['#312e81', '20,000+'],
    ['#4f46e5', '5,000–20,000'],
    ['#818cf8', '2,000–5,000'],
    ['#c7d2fe', '1–2,000'],
    ['#e2e8f0', '0 / Uninhabited']
  ],
  density: [
    ['#312e81', '1,000+ / km²'],
    ['#4f46e5', '500–1,000 / km²'],
    ['#818cf8', '250–500 / km²'],
    ['#c7d2fe', '1–250 / km²'],
    ['#e2e8f0', '0 / Uninhabited']
  ],
  road: [
    ['#15803d', '0–3 km'],
    ['#84cc16', '3–5 km'],
    ['#eab308', '5–8 km'],
    ['#f97316', '8–12 km'],
    ['#dc2626', 'Above 12 km']
  ],
  straight: [
    ['#15803d', '0–3 km'],
    ['#84cc16', '3–5 km'],
    ['#eab308', '5–8 km'],
    ['#f97316', '8–12 km'],
    ['#dc2626', 'Above 12 km']
  ]
}

function phfrOf(p) {
  const pop = Number(p.pop) || 0
  const hosp = Number(p.hospitals_inside) || 0
  if (pop <= 0) return null
  return (10000 * hosp) / pop
}

function getColor(mode, p) {
  if (mode === 'priority') {
    if (p.priority_level === 'High Priority') return '#dc2626'
    if (p.priority_level === 'Medium Priority') return '#f59e0b'
    if (p.priority_level === 'Low Priority') return '#16a34a'
    return '#94a3b8'
  }
  if (mode === 'served') {
    if ((Number(p.pop) || 0) <= 0) return '#cbd5e1'
    return (Number(p.hospitals_inside) || 0) > 0 ? '#16a34a' : '#dc2626'
  }
  if (mode === 'phfr') {
    const r = phfrOf(p)
    if (r === null) return '#e2e8f0'
    if (r >= 5) return '#15803d'
    if (r >= 2) return '#4ade80'
    if (r >= 1) return '#facc15'
    if (r > 0) return '#f97316'
    return '#dc2626'
  }
  if (mode === 'pop') {
    const v = p.pop || 0
    if (v >= 20000) return '#312e81'
    if (v >= 5000) return '#4f46e5'
    if (v >= 2000) return '#818cf8'
    if (v > 0) return '#c7d2fe'
    return '#e2e8f0'
  }
  if (mode === 'density') {
    const v = p.pop_density || 0
    if (v >= 1000) return '#312e81'
    if (v >= 500) return '#4f46e5'
    if (v >= 250) return '#818cf8'
    if (v > 0) return '#c7d2fe'
    return '#e2e8f0'
  }
  const d = mode === 'road' ? (p.network_hosp_km || 0) : (p.nearest_hosp_km || 0)
  if (d <= 3) return '#15803d'
  if (d <= 5) return '#84cc16'
  if (d <= 8) return '#eab308'
  if (d <= 12) return '#f97316'
  return '#dc2626'
}

function escapeCsv(value) {
  const text = String(value ?? '')
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

function exportVillagesCsv(rows) {
  const headers = [
    'Village', 'Taluk', 'Type', 'Population', 'Area_km2', 'Density_per_km2',
    'Hospitals_Inside', 'Straight_Line_km', 'Nearest_Hospital_SL',
    'Road_Network_km', 'Nearest_Hospital_Road', 'Detour_Ratio',
    'Main_Road_Snap_km', 'Main_Road_km', 'Priority_Score', 'Priority_Level'
  ]
  const lines = rows.map((p) =>
    [
      p.village, p.subdistric, p.total_urban_rural, p.pop, p.area_km2, p.pop_density,
      p.hospitals_inside, p.nearest_hosp_km, p.nearest_hosp_name,
      p.network_hosp_km, p.network_hosp_name, p.detour_ratio,
      p.village_to_road_km, p.main_road_km, p.priority_score, p.priority_level
    ].map(escapeCsv).join(',')
  )
  const blob = new Blob([[headers.join(','), ...lines].join('\n')], {
    type: 'text/csv;charset=utf-8;'
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'tirunelveli_village_analysis.csv'
  a.click()
  URL.revokeObjectURL(url)
}

export default function VillageAnalysis({ boundary, isAdmin = false }) {
  const [summary, setSummary] = useState(null)
  const [geo, setGeo] = useState(null)
  const [paper, setPaper] = useState(null)
  const [error, setError] = useState('')
  const [mode, setMode] = useState('priority')
  const [talukFilter, setTalukFilter] = useState('All')
  const [priorityFilter, setPriorityFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [sortKey, setSortKey] = useState('priority_score')

  useEffect(() => {
    const apiBase = import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000'
    Promise.all([
      fetch(`${apiBase}/api/village-analysis`).then((r) => {
        if (!r.ok) throw new Error('Summary API ' + r.status)
        return r.json()
      }),
      fetch(`${apiBase}/api/villages`).then((r) => {
        if (!r.ok) throw new Error('Villages API ' + r.status)
        return r.json()
      }),
      fetch(`${apiBase}/api/paper-metrics`).then((r) => (r.ok ? r.json() : null))
    ])
      .then(([s, g, pm]) => {
        setSummary(s)
        setGeo(g)
        setPaper(pm)
        setError('')
      })
      .catch(() => setError('Could not load village analysis. Check that python app.py is running.'))
  }, [])

  const features = useMemo(() => geo?.features || [], [geo])
  const taluks = useMemo(
    () => ['All', ...new Set(features.map((f) => f.properties.subdistric).filter(Boolean)).values()].sort(),
    [features]
  )

  const filteredRows = useMemo(() => {
    const norm = (s) => String(s || '').toLowerCase().replaceAll('th', 't')
    const q = norm(search.trim())
    return features
      .map((f) => f.properties)
      .filter((p) => (talukFilter === 'All' || p.subdistric === talukFilter))
      .filter((p) => (priorityFilter === 'All' || p.priority_level === priorityFilter))
      .filter((p) => !q || norm(p.village).includes(q))
      .sort((a, b) => (Number(b[sortKey]) || 0) - (Number(a[sortKey]) || 0))
  }, [features, talukFilter, priorityFilter, search, sortKey])

  if (error) {
    return (
      <section className="panel" style={{ margin: '24px 0' }}>
        <h3>Village & Gap Analysis</h3>
        <p style={{ color: '#dc2626' }}>{error}</p>
      </section>
    )
  }

  if (!summary || !geo) {
    return (
      <section className="panel" style={{ margin: '24px 0' }}>
        <h3>Village & Gap Analysis</h3>
        <p>Loading real Census 2011, Survey of India, and road-network results…</p>
      </section>
    )
  }

  const totals = summary.coverage.totals
  const netStats = summary.network.network_distance_stats_km
  const covCompare = summary.network.coverage_comparison
  const talukSummary = summary.coverage.taluk_summary
  const pca = summary.priority_workers.working_population_pca_2011
  const pcaTotal = pca.segments.find((s) => s.segment === 'Total')
  const priorityInfo = summary.priority_workers.priority_scoring
  const highCount = priorityInfo.breakdown.find((b) => b.level === 'High Priority')?.units || 0
  const cov5 = covCompare.find((c) => c.radius_km === 5)

  return (
    <>
      <section className="panel" style={{ margin: '24px 0' }}>
        <h3>Village-Level Population, Road Distance & Priority Analysis</h3>
        <p>
          Survey of India village boundaries (via NWIC) + Census 2011 population + OSM hospitals (240) + OSM main-road shortest paths (<code>EPSG:32643</code>). Zero fake values, zero double counting.
        </p>

        <div className="stats" style={{ marginTop: '14px', marginBottom: 0 }}>
          <div className="stat-card" style={{ cursor: 'default' }}>
            <span>Post-2019 Population</span>
            <h2>{totals.total_population.toLocaleString('en-IN')}</h2>
            <small>{totals.populated_units} populated / {totals.total_units} units</small>
          </div>
          <div className="stat-card" style={{ cursor: 'default' }}>
            <span>Avg Road Distance</span>
            <h2>{netStats.mean_pop_weighted_km} km</h2>
            <small>Pop-weighted (unweighted {netStats.mean_unweighted_km} km)</small>
          </div>
          <div className="stat-card" style={{ cursor: 'default' }}>
            <span>5 km Road Coverage</span>
            <h2>{cov5?.network_covered_pct}%</h2>
            <small>vs {cov5?.straight_line_covered_pct}% straight-line</small>
          </div>
          <div className="stat-card" style={{ cursor: 'default' }}>
            <span>High Priority Units</span>
            <h2>{highCount}</h2>
            <small>Equal-weight 3-factor gap score</small>
          </div>
        </div>
      </section>

      <section className="panel" style={{ margin: '24px 0' }}>
        <h3>Interactive Village Map</h3>
        <p>Switch layers to compare priority gap, served vs underserved villages, PHFR per 10,000, population, density, road-network distance, and straight-line distance.</p>

        <div className="filter-pills">
          {MAP_MODES.map((m) => (
            <button
              type="button"
              key={m.key}
              className={mode === m.key ? 'filter-pill active' : 'filter-pill'}
              style={mode === m.key ? { background: '#4f46e5', borderColor: '#4f46e5', color: 'white' } : {}}
              onClick={() => setMode(m.key)}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="legend-row">
          {LEGENDS[mode].map(([color, label]) => (
            <span key={label} className="legend-item">
              <span className="legend-swatch" style={{ background: color }} />
              {label}
            </span>
          ))}
        </div>

        <MapContainer
          center={[8.55, 77.6]}
          zoom={9}
          minZoom={9}
          maxBounds={[[8.05, 77.0], [9.05, 78.1]]}
          maxBoundsViscosity={1.0}
          preferCanvas={true}
          style={{ height: '480px', width: '100%', borderRadius: '10px' }}
        >
          <TileLayer
            attribution='&copy; OpenStreetMap contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <GeoJSON
            key={mode}
            data={geo}
            style={(feature) => ({
              fillColor: getColor(mode, feature.properties),
              color: '#334155',
              weight: 0.7,
              fillOpacity: 0.72
            })}
            onEachFeature={(feature, layer) => {
              const p = feature.properties
              const r = phfrOf(p)
              const status = (Number(p.pop) || 0) <= 0
                ? 'Uninhabited / No Pop'
                : (Number(p.hospitals_inside) || 0) > 0
                  ? 'Served (≥1 hospital inside)'
                  : 'Underserved (0 inside)'
              const phfrText = r === null
                ? `N/A (pop=0, ${p.hospitals_inside} hosp)`
                : `${r.toFixed(2)} per 10,000`
              layer.bindPopup(
                `<strong>${p.village}</strong> (${p.subdistric})<br/>` +
                `Type: ${p.total_urban_rural} | Pop: ${Number(p.pop).toLocaleString('en-IN')}<br/>` +
                `Density: ${p.pop_density} / km²<br/>` +
                `Status: <b>${status}</b><br/>` +
                `PHFR: <b>${phfrText}</b><br/>` +
                `Straight-line: <b>${p.nearest_hosp_km} km</b> (${p.nearest_hosp_name})<br/>` +
                `Road network: <b>${p.network_hosp_km} km</b> (${p.detour_ratio}× detour)<br/>` +
                `Hospitals inside: <b>${p.hospitals_inside}</b> | Main road snap: <b>${p.village_to_road_km} km</b><br/>` +
                `Poor road access: <b>${p.poor_road_access ? 'Yes' : 'No'}</b><br/>` +
                `Priority: <b>${p.priority_level}</b> (${p.priority_score})`
              )
            }}
          />
          {boundary && (
            <GeoJSON data={boundary} style={{ color: '#0f172a', weight: 2, fill: false }} />
          )}
        </MapContainer>
      </section>

      <section className="panel" style={{ margin: '24px 0' }}>
        <h3>Coverage Comparison: 1, 3, 5 & 10 km (Zero Double Counting)</h3>
        <p>Comparing straight-line distance vs actual OSM main-road shortest-path distance across all 275 populated units ({totals.total_population.toLocaleString('en-IN')} people).</p>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', textAlign: 'left' }}>
            <thead>
              <tr>
                <th>Distance</th>
                <th>Road Covered (People)</th>
                <th>Road Covered %</th>
                <th>Road Not Covered</th>
                <th>Straight-Line %</th>
                <th>Units Covered (Road)</th>
              </tr>
            </thead>
            <tbody>
              {covCompare.map((c) => (
                <tr key={c.radius_km}>
                  <td><strong>{c.radius_km} km</strong></td>
                  <td>{c.network_covered_pop.toLocaleString('en-IN')}</td>
                  <td>{c.network_covered_pct}%</td>
                  <td>{c.network_not_covered_pop.toLocaleString('en-IN')} ({c.network_not_covered_pct}%)</td>
                  <td>{c.straight_line_covered_pct}%</td>
                  <td>{c.network_covered_units} / {totals.populated_units}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <BarChart
          title="Population Covered by Road Network (%)"
          items={covCompare.map((c) => ({
            label: `Within ${c.radius_km} km (road)`,
            value: c.network_covered_pct,
            display: `${c.network_covered_pct}% (vs ${c.straight_line_covered_pct}% straight-line)`,
            color: '#4f46e5'
          }))}
        />
      </section>

      <section className="panel" style={{ margin: '24px 0' }}>
        <h3>Taluk-wise Summary (Post-2019 Tirunelveli)</h3>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', textAlign: 'left' }}>
            <thead>
              <tr>
                <th>Taluk</th>
                <th>Units</th>
                <th>Population</th>
                <th>Area (km²)</th>
                <th>Density (/ km²)</th>
                <th>Hospitals</th>
                <th>Pop-Wtd Dist</th>
                <th>Pop &gt; 5 km (SL)</th>
              </tr>
            </thead>
            <tbody>
              {talukSummary.map((t) => (
                <tr key={t.taluk}>
                  <td><strong>{t.taluk}</strong></td>
                  <td>{t.units}</td>
                  <td>{t.population.toLocaleString('en-IN')}</td>
                  <td>{t.area_km2.toFixed(2)}</td>
                  <td>{t.density_per_km2}</td>
                  <td>{t.hospitals}</td>
                  <td>{t.pop_weighted_dist_km} km</td>
                  <td>{t.beyond_5km_pop.toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel" style={{ margin: '24px 0' }}>
        <h3>Working Population (Census of India 2011 PCA)</h3>
        <div style={{ padding: '10px 14px', marginBottom: '14px', background: '#fef3c7', borderLeft: '4px solid #f59e0b', borderRadius: '8px', fontSize: '13px', color: '#0f172a' }}>
          <strong>Important note:</strong> Official district-level PCA is <strong>pre-2019 undivided Tirunelveli</strong> (30.77 lakh, includes Tenkasi). Village-level occupation counts are not included in the SOI file, so no village worker counts are fabricated.
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', textAlign: 'left' }}>
            <thead>
              <tr>
                <th>Segment</th>
                <th>Population</th>
                <th>Total Workers</th>
                <th>WPR %</th>
                <th>Main</th>
                <th>Marginal</th>
                <th>Cultivators</th>
                <th>Agri Labourers</th>
                <th>Household Ind.</th>
                <th>Other Workers</th>
              </tr>
            </thead>
            <tbody>
              {pca.segments.map((s) => (
                <tr key={s.segment}>
                  <td><strong>{s.segment}</strong></td>
                  <td>{s.total_population.toLocaleString('en-IN')}</td>
                  <td>{s.total_workers.toLocaleString('en-IN')}</td>
                  <td>{s.work_participation_pct}%</td>
                  <td>{s.main_workers.toLocaleString('en-IN')}</td>
                  <td>{s.marginal_workers.toLocaleString('en-IN')}</td>
                  <td>{s.cultivators.toLocaleString('en-IN')}</td>
                  <td>{s.agricultural_labourers.toLocaleString('en-IN')}</td>
                  <td>{s.household_industry.toLocaleString('en-IN')}</td>
                  <td>{s.other_workers.toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pcaTotal && (
          <BarChart
            title="Workers by Category — Undivided Tirunelveli (Census 2011)"
            items={[
              { label: 'Other Workers', value: pcaTotal.other_workers_pct_of_workers, display: `${pcaTotal.other_workers.toLocaleString('en-IN')} (${pcaTotal.other_workers_pct_of_workers}%)`, color: '#4f46e5' },
              { label: 'Agricultural Labourers', value: pcaTotal.agri_labourers_pct_of_workers, display: `${pcaTotal.agricultural_labourers.toLocaleString('en-IN')} (${pcaTotal.agri_labourers_pct_of_workers}%)`, color: '#0d9488' },
              { label: 'Household Industry', value: pcaTotal.hh_industry_pct_of_workers, display: `${pcaTotal.household_industry.toLocaleString('en-IN')} (${pcaTotal.hh_industry_pct_of_workers}%)`, color: '#f59e0b' },
              { label: 'Cultivators', value: pcaTotal.cultivators_pct_of_workers, display: `${pcaTotal.cultivators.toLocaleString('en-IN')} (${pcaTotal.cultivators_pct_of_workers}%)`, color: '#16a34a' }
            ]}
          />
        )}
      </section>

      <section className="panel" style={{ margin: '24px 0' }}>
        <div className="hospital-header">
          <div>
            <h3>Village Table ({filteredRows.length} units)</h3>
            <p className="filter-summary" style={{ marginBottom: 0 }}>
              Equal-weight 3-factor score (33.3% each): log density, road distance, and distance to nearest main road.
            </p>
          </div>
          {isAdmin ? (
            <button
              type="button"
              className="btn-primary"
              disabled={filteredRows.length === 0}
              onClick={() => exportVillagesCsv(filteredRows)}
            >
              Export CSV ({filteredRows.length})
            </button>
          ) : (
            <span className="view-only-badge">Export: Admin only</span>
          )}
        </div>

        <div className="village-controls">
          <input
            type="search"
            placeholder="Search village or town"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select value={talukFilter} onChange={(e) => setTalukFilter(e.target.value)}>
            {taluks.map((t) => <option key={t} value={t}>{t === 'All' ? 'All Taluks' : t}</option>)}
          </select>
          <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
            <option value="All">All Priorities</option>
            <option value="High Priority">High Priority</option>
            <option value="Medium Priority">Medium Priority</option>
            <option value="Low Priority">Low Priority</option>
            <option value="Uninhabited / No Pop Data">Uninhabited / No Pop</option>
          </select>
          <select value={sortKey} onChange={(e) => setSortKey(e.target.value)}>
            <option value="priority_score">Sort: Priority Score</option>
            <option value="network_hosp_km">Sort: Road Distance</option>
            <option value="nearest_hosp_km">Sort: Straight-Line Dist</option>
            <option value="pop">Sort: Population</option>
            <option value="pop_density">Sort: Density</option>
            <option value="detour_ratio">Sort: Detour Ratio</option>
          </select>
        </div>

        <div style={{ maxHeight: '50vh', overflow: 'auto' }}>
          <table style={{ width: '100%', textAlign: 'left' }}>
            <thead>
              <tr>
                <th>Village / Town</th>
                <th>Taluk</th>
                <th>Type</th>
                <th>Pop</th>
                <th>Density</th>
                <th>SL (km)</th>
                <th>Road (km)</th>
                <th>Detour</th>
                <th>Score</th>
                <th>Priority</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((p, i) => (
                <tr key={`${p.village}-${p.subdistric}-${i}`}>
                  <td><strong>{p.village}</strong></td>
                  <td>{p.subdistric}</td>
                  <td>{p.total_urban_rural}</td>
                  <td>{Number(p.pop).toLocaleString('en-IN')}</td>
                  <td>{p.pop_density}</td>
                  <td>{p.nearest_hosp_km}</td>
                  <td>{p.network_hosp_km}</td>
                  <td>{p.detour_ratio}×</td>
                  <td>{p.priority_score}</td>
                  <td>
                    <span
                      className="class-badge"
                      style={{
                        background: getColor('priority', p),
                        color: p.priority_level === 'Medium Priority' ? '#0f172a' : 'white'
                      }}
                    >
                      {p.priority_level.replace(' Priority', '').replace(' / No Pop Data', '')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {paper && (
        <section className="panel" style={{ margin: '24px 0' }}>
          <h3>Spatial Disparity Metrics (Base Paper: Haq et al., 2025)</h3>
          <p>
            Average Nearest Neighbor (ANN), Facility Ratio (PHFR per 10,000), Served vs Underserved Villages, and inter-taluk Coefficient of Variation (CV %).
          </p>

          <div className="stats" style={{ marginTop: '14px', marginBottom: '18px' }}>
            <div className="stat-card" style={{ cursor: 'default' }}>
              <span>ANN Pattern (NNR)</span>
              <h2>{paper.ann.nn_ratio}</h2>
              <small>{paper.ann.pattern} · z = {paper.ann.z_score} · p {paper.ann.p_value_display}</small>
            </div>
            <div className="stat-card" style={{ cursor: 'default' }}>
              <span>District PHFR</span>
              <h2>{paper.district_phfr.phfr_per_10k}</h2>
              <small>per 10,000 ({paper.district_phfr.persons_per_hospital.toLocaleString('en-IN')} / hosp)</small>
            </div>
            <div className="stat-card" style={{ cursor: 'default' }}>
              <span>Served Villages</span>
              <h2>{paper.village_coverage_inside_boundary.served_pct}%</h2>
              <small>{paper.village_coverage_inside_boundary.served_units} / {paper.village_coverage_inside_boundary.populated_units} have ≥1 hosp inside</small>
            </div>
            <div className="stat-card" style={{ cursor: 'default' }}>
              <span>Underserved Villages</span>
              <h2>{paper.village_coverage_inside_boundary.underserved_pct}%</h2>
              <small>{paper.village_coverage_inside_boundary.underserved_units} units ({paper.village_coverage_inside_boundary.underserved_pop_pct}% pop)</small>
            </div>
          </div>

          <p className="about-note" style={{ marginBottom: '16px' }}>
            <strong>ANN Interpretation:</strong> Observed mean nearest-hospital distance is <strong>{paper.ann.observed_mean_m} m</strong> vs expected random <strong>{paper.ann.expected_mean_m} m</strong>.
            Unlike Bathinda (NNR 1.15, dispersed incl. rural SCs/PHCs), Tirunelveli OSM hospitals are strongly <strong>clustered</strong> inside urban towns.
          </p>

          <h4 style={{ marginBottom: '8px', color: '#0f172a' }}>Taluk-wise Served Villages &amp; Facility Ratio (PHFR)</h4>
          <div style={{ overflowX: 'auto', marginBottom: '18px' }}>
            <table style={{ width: '100%', textAlign: 'left' }}>
              <thead>
                <tr>
                  <th>Taluk</th>
                  <th>Served Units</th>
                  <th>Served %</th>
                  <th>Hospitals (All)</th>
                  <th>PHFR / 10k</th>
                  <th>Persons / Hosp</th>
                  <th>Pop-Wtd Road Dist</th>
                </tr>
              </thead>
              <tbody>
                {paper.taluk_disparity.map((t) => (
                  <tr key={t.taluk}>
                    <td><strong>{t.taluk}</strong></td>
                    <td>{t.served_units} / {t.populated_units}</td>
                    <td>{t.served_pct}%</td>
                    <td>{t.hospitals}</td>
                    <td>{t.phfr_per_10k}</td>
                    <td>{t.persons_per_hospital.toLocaleString('en-IN')}</td>
                    <td>{t.pop_weighted_road_km} km</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h4 style={{ marginBottom: '8px', color: '#0f172a' }}>Inter-Taluk Disparity — Coefficient of Variation (CV %)</h4>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', textAlign: 'left' }}>
              <thead>
                <tr>
                  <th>Indicator</th>
                  <th>Mean</th>
                  <th>Std Dev</th>
                  <th>CV (%)</th>
                  <th>Disparity</th>
                </tr>
              </thead>
              <tbody>
                {paper.coefficient_of_variation.map((c) => (
                  <tr key={c.indicator}>
                    <td><strong>{c.indicator}</strong></td>
                    <td>{c.mean.toLocaleString('en-IN')} {c.unit}</td>
                    <td>{c.std_dev.toLocaleString('en-IN')}</td>
                    <td><strong>{c.cv_pct}%</strong></td>
                    <td>{c.disparity_level}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <BarChart
            title="Inter-Taluk Inequality (CV %, higher = more unequal)"
            items={paper.coefficient_of_variation.map((c) => ({
              label: c.indicator,
              value: c.cv_pct,
              display: `${c.cv_pct}% (${c.disparity_level})`,
              color: c.cv_pct >= 60 ? '#dc2626' : c.cv_pct >= 30 ? '#f59e0b' : '#4f46e5'
            }))}
          />

          <ul style={{ paddingLeft: '20px', fontSize: '12px', color: '#64748b', lineHeight: 1.6, marginTop: '14px' }}>
            {paper.limitations.map((item, i) => <li key={i}>{item}</li>)}
          </ul>
        </section>
      )}

      <section className="panel" style={{ margin: '24px 0' }}>
        <h3>Data Quality Notes & Limitations</h3>
        <ul style={{ paddingLeft: '20px', fontSize: '13px', color: '#475569', lineHeight: 1.7 }}>
          {priorityInfo.data_quality_notes.map((n, i) => <li key={i}>{n}</li>)}
          <li>{summary.network.limitation}</li>
          <li>{pca.data_limitation}</li>
        </ul>
      </section>
    </>
  )
}
