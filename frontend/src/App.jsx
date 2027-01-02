import { useState, useEffect } from 'react'
import './App.css'
import Accessibility from './Accessibility.jsx'
import Hospitals from './Hospitals.jsx'
import Priority from './Priority.jsx'
import Reports from './Reports.jsx'
import Roads from './Roads.jsx'
import VillageAnalysis from './VillageAnalysis.jsx'
import Login from './Login.jsx'
import BarChart from './BarChart.jsx'
import { MapContainer, TileLayer, CircleMarker, Popup, GeoJSON } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'

function App() {
  const [activePage, setActivePage] = useState('Dashboard')
  const [menuOpen, setMenuOpen] = useState(false)

  // Stay logged in while this browser tab is open (admin = full control, user = view-only)
  const [role, setRole] = useState(() => {
    const saved = sessionStorage.getItem('role')
    if (saved === 'admin' || saved === 'user') return saved
    return sessionStorage.getItem('admin') === 'yes' ? 'admin' : null
  })
  const isAdmin = role === 'admin'

  function login(selectedRole) {
    sessionStorage.setItem('role', selectedRole)
    if (selectedRole === 'admin') sessionStorage.setItem('admin', 'yes')
    else sessionStorage.removeItem('admin')
    setRole(selectedRole)
  }

  function logout() {
    sessionStorage.removeItem('role')
    sessionStorage.removeItem('admin')
    setActivePage('Dashboard')
    setRole(null)
  }

  // Session-only custom hospitals managed by Admin (does NOT alter OSM GeoPackage)
  const [customHospitals, setCustomHospitals] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem('customHospitals') || '[]')
    } catch {
      return []
    }
  })

  function saveCustomHospitals(next) {
    setCustomHospitals(next)
    sessionStorage.setItem('customHospitals', JSON.stringify(next))
  }

  const [hospitals, setHospitals] = useState([])
  const [hospitalNotice, setHospitalNotice] = useState('')
  const [summary, setSummary] = useState(null)

  useEffect(() => {
    const apiBase = import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000'

    fetch(`${apiBase}/api/summary`)
      .then((res) => {
        if (!res.ok) throw new Error('API error ' + res.status)
        return res.json()
      })
      .then(setSummary)
      .catch(() => setSummary(null))

    fetch(`${apiBase}/api/hospitals`)
      .then((res) => {
        if (!res.ok) throw new Error('API error ' + res.status)
        return res.json()
      })
      .then((data) => {
        setHospitals(data.features)
        setHospitalNotice('')
      })
      .catch(() => {
        fetch('/hospitals.geojson')
          .then((res) => {
            if (!res.ok) throw new Error('Local file error ' + res.status)
            return res.json()
          })
          .then((data) => {
            setHospitals(data.features)
            setHospitalNotice('Showing local hospital copy (start python app.py for live API).')
          })
          .catch((err) => {
            console.error('Could not load hospitals', err)
            setHospitalNotice('Could not load hospital data. Check that python app.py is running.')
          })
      })
  }, [])

  const [boundary, setBoundary] = useState(null)

  useEffect(() => {
    const online =
      'https://nominatim.openstreetmap.org/search?q=Tirunelveli+district,+Tamil+Nadu&format=geojson&polygon_geojson=1&limit=1'

    // Use the saved file first; go online only if it is missing
    fetch('/boundary.geojson')
      .then((res) => {
        if (!res.ok) throw new Error('Local boundary error ' + res.status)
        return res.json()
      })
      .catch(() => fetch(online).then((res) => res.json()))
      .then(setBoundary)
      .catch((err) => console.error('Could not load district boundary', err))
  }, [])

  const accessSummary = [
    { label: 'Very High', value: 11.6, display: '452.10 km² (11.6%)', color: '#0f7b1f' },
    { label: 'High', value: 18.1, display: '704.58 km² (18.1%)', color: '#44cc16' },
    { label: 'Moderate', value: 29.9, display: '1,160.80 km² (29.9%)', color: '#eab308' },
    { label: 'Low', value: 19.7, display: '765.72 km² (19.7%)', color: '#f97316' },
    { label: 'Very Low', value: 20.7, display: '804.71 km² (20.7%)', color: '#ef4444' }
  ]

  const menuItems = [
    'Dashboard',
    'Hospital Infrastructure',
    'Road Infrastructure',
    'Accessibility Analysis',
    'Village Analysis',
    'Priority Areas',
    'Reports'
  ]

  const analysisModules = [
    { label: 'Hospital Distribution', detail: '240 OSM facilities mapped', target: 'Hospital Infrastructure' },
    { label: 'Hospital Accessibility', detail: 'Raster + 1–10 km coverage', target: 'Accessibility Analysis' },
    { label: 'Road Connectivity', detail: '2,450.4 km · 99.45% connected', target: 'Road Infrastructure' },
    { label: 'Infrastructure Gap Analysis', detail: 'High / Medium / Low tiers', target: 'Priority Areas' }
  ]

  function navigateTo(page) {
    setActivePage(page)
    setMenuOpen(false)
  }

  const roadKmDisplay = summary?.road_total_km
    ? Math.round(summary.road_total_km).toLocaleString('en-IN')
    : '2,450'

  const allHospitals = [...hospitals, ...customHospitals]

  if (!role) return <Login onLogin={login} />

  return (
    <div className="app">
      {menuOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={menuOpen ? 'sidebar open' : 'sidebar'}>
        <h2>Infrastructure<span>360</span></h2>
        <p className="subtitle">STRUCTURE MANAGER</p>

        <p className="menu-title">MAIN MENU</p>

        {menuItems.map((item, index) => (
          <button
            key={item}
            className={activePage === item ? 'menu-item active' : 'menu-item'}
            onClick={() => navigateTo(item)}
          >
            <span>{['▦', '✚', '⌁', '◎', '◈', '⚑', '▤'][index]}</span>
            {item}
          </button>
        ))}

        <div className="sidebar-bottom">
          <p>Study Area</p>
          <strong>Tirunelveli District</strong>
          <small>Tamil Nadu, India</small>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="menu-toggle"
              aria-label="Toggle navigation menu"
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              ☰
            </button>
            <div>
              <h3>{activePage}</h3>
              <p>Infrastructure monitoring and decision support</p>
            </div>
          </div>
          <button type="button" className={isAdmin ? 'admin' : 'admin user-pill'} onClick={logout}>
            {isAdmin ? 'Admin' : 'User · View Only'} <span className="admin-divider">|</span> Logout
          </button>
        </header>

        {hospitalNotice && (
          <p style={{ color: '#b45309', background: '#fef3c7', padding: '10px 14px', borderRadius: '8px', marginBottom: '16px', fontSize: '13px' }}>
            {hospitalNotice}
          </p>
        )}

        <div key={activePage} className="page-enter">
        {activePage === 'Hospital Infrastructure' ? (
          <Hospitals
            hospitals={allHospitals}
            boundary={boundary}
            isAdmin={isAdmin}
            customHospitals={customHospitals}
            onSaveCustom={saveCustomHospitals}
          />
        ) : activePage === 'Road Infrastructure' ? (
          <Roads boundary={boundary} />
        ) : activePage === 'Accessibility Analysis' ? (
          <Accessibility hospitals={allHospitals} boundary={boundary} />
        ) : activePage === 'Village Analysis' ? (
          <VillageAnalysis boundary={boundary} isAdmin={isAdmin} />
        ) : activePage === 'Priority Areas' ? (
          <Priority hospitals={allHospitals} boundary={boundary} />
        ) : activePage === 'Reports' ? (
          <Reports hospitalCount={allHospitals.length} isAdmin={isAdmin} />
        ) : (
          <>
            <section className="welcome">
              <div>
                <h1>Infrastructure Structure Manager</h1>
                <p>
                  Hospital and road infrastructure analysis
                  for Tirunelveli District.
                </p>
              </div>
              <span className="district-tag">TIRUNELVELI DISTRICT</span>
            </section>

            <section className="stats">
              <button type="button" className="stat-card" onClick={() => navigateTo('Hospital Infrastructure')}>
                <div className="stat-head">
                  <span>Hospital Facilities</span>
                  <div className="stat-icon icon-indigo" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </div>
                </div>
                <h2>{allHospitals.length || summary?.hospital_count || '--'}</h2>
                <small>{customHospitals.length ? `Incl. ${customHospitals.length} admin added →` : 'From OpenStreetMap →'}</small>
              </button>

              <button type="button" className="stat-card" onClick={() => navigateTo('Road Infrastructure')}>
                <div className="stat-head">
                  <span>Road Network</span>
                  <div className="stat-icon icon-sky" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 19 8 5m8 0 4 14M12 7v2m0 4v2m0 4v0" />
                    </svg>
                  </div>
                </div>
                <h2>{roadKmDisplay}</h2>
                <small>{summary ? 'km live from API →' : 'km of main roads →'}</small>
              </button>

              <button type="button" className="stat-card" onClick={() => navigateTo('Accessibility Analysis')}>
                <div className="stat-head">
                  <span>Accessibility Gaps</span>
                  <div className="stat-icon icon-amber" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="8" />
                      <circle cx="12" cy="12" r="3" />
                      <path d="M12 2v2m0 16v2M2 12h2m16 0h2" />
                    </svg>
                  </div>
                </div>
                <h2>40.4%</h2>
                <small>Area with low or very low access →</small>
              </button>

              <button type="button" className="stat-card" onClick={() => navigateTo('Village Analysis')}>
                <div className="stat-head">
                  <span>High Priority Areas</span>
                  <div className="stat-icon icon-rose" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 21V4m0 0h11l-2.5 4.5L16 13H5" />
                    </svg>
                  </div>
                </div>
                <h2>1,130.87</h2>
                <small>km² across 92 units →</small>
              </button>
            </section>


            <section className="content-grid">
              <div className="panel map-panel">
                <h3>District Infrastructure Map</h3>
                <p>Hospital locations and district boundary (click any marker for name)</p>

                <MapContainer
                  center={[8.58, 77.60]}
                  zoom={9.5}
                  zoomSnap={0.5}
                  minZoom={9}
                  maxBounds={[[8.05, 77.0], [9.05, 78.1]]}
                  maxBoundsViscosity={1.0}
                  scrollWheelZoom={true}
                  className="dashboard-map"
                >
                  <TileLayer
                    attribution='&copy; OpenStreetMap contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />

                  {boundary && (
                    <GeoJSON
                      data={boundary}
                      style={{ color: '#0f172a', weight: 2.5, fill: false }}
                    />
                  )}

                  {allHospitals.map((hospital, i) => {
                    const [lng, lat] = hospital.geometry.coordinates
                    const hName = hospital.properties.name || 'Unnamed hospital'
                    const isCustom = Boolean(hospital.properties.isCustom)
                    return (
                      <CircleMarker
                        key={i}
                        center={[lat, lng]}
                        radius={isCustom ? 7 : 5}
                        pathOptions={{ color: isCustom ? '#4f46e5' : '#dc2626', fillOpacity: 0.85 }}
                      >
                        <Popup>
                          <strong>{hName}</strong>
                          <br />
                          Source: {isCustom ? 'Admin Added (session)' : 'OpenStreetMap'}
                          <br />
                          {lat.toFixed(5)}, {lng.toFixed(5)}
                          <br />
                          <a href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noreferrer">
                            Open in Google Maps →
                          </a>
                        </Popup>
                      </CircleMarker>
                    )
                  })}
                </MapContainer>
              </div>

              <div className="panel modules-panel">
                <div className="modules-head">
                  <div>
                    <h3>Analysis Modules</h3>
                    <p>Project analysis progress — click to open</p>
                  </div>
                  <span className="modules-count">4 / 4</span>
                </div>

                <div className="modules-progress" aria-label="4 of 4 modules completed">
                  <div className="modules-progress-fill" style={{ width: '100%' }} />
                </div>

                <div className="modules-list">
                  {analysisModules.map((mod) => (
                    <button
                      type="button"
                      className="module-item module-link"
                      key={mod.label}
                      onClick={() => navigateTo(mod.target)}
                    >
                      <div className="module-info">
                        <strong>{mod.label}</strong>
                        <small>{mod.detail}</small>
                      </div>
                      <span className="status-badge">
                        <span className="status-dot" />
                        Done
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="panel dashboard-section">
              <h3>Accessibility Class Distribution</h3>
              <p>Share of Tirunelveli District area by composite accessibility class (QGIS equal-weight overlay)</p>
              <BarChart items={accessSummary} />
            </section>

            <section className="panel about-panel dashboard-section">
              <h3>About &amp; Methodology</h3>
              <p>GIS-based hospital, road-network, and healthcare accessibility gap analysis for Tirunelveli District, Tamil Nadu (Academic Project 2026–2027).</p>

              <div className="about-grid">
                <div className="about-card">
                  <h4>About &amp; Data Sources</h4>
                  <p>
                    Analyses <strong>293 villages &amp; urban towns</strong> (<strong>3,891.29 km²</strong> SOI polygons inside the <strong>3,892.47 km²</strong> OSM district boundary, 0.03% edge difference), <strong>240 hospitals</strong>, and <strong>2,450.4 km</strong> of main roads.
                  </p>
                  <ul className="about-list">
                    <li><strong>Census 2011 via Survey of India / NWIC <em>(Official, post-2019)</em>:</strong> <strong>16.92 lakh</strong> (1,692,296) village &amp; town population</li>
                    <li><strong>WorldPop 2020 <em>(Modelled estimate, NOT census)</em>:</strong> <strong>19.19 lakh</strong> raster overlay estimate used in Reports &amp; Priority Areas</li>
                    <li><strong>Census 2011 PCA <em>(Official, pre-2019 undivided)</em>:</strong> <strong>30.77 lakh</strong> incl. Tenkasi — used only for district worker breakdown</li>
                    <li><strong>OpenStreetMap &amp; QGIS 3.44:</strong> Hospitals, main roads &amp; accessibility rasters</li>
                  </ul>
                </div>

                <div className="about-card">
                  <h4>Methodology Steps</h4>
                  <ol className="method-steps">
                    <li><strong>Projection:</strong> Converted all layers to <code>EPSG:32643</code> (UTM Zone 43N, metres) for accurate length &amp; area.</li>
                    <li><strong>Distance &amp; Routing:</strong> Calculated straight-line and actual road-network shortest paths (multi-source Dijkstra, 99.45% connected).</li>
                    <li><strong>Coverage (No Double Counting):</strong> Measured 1, 3, 5 &amp; 10 km access using unique assignment &amp; dissolved buffer union.</li>
                    <li><strong>Priority Scoring:</strong> Equal-weight (33.3% each) min-max score from log density, road-network distance &amp; distance to nearest main road.</li>
                  </ol>
                </div>
              </div>

              <div className="tech-row">
                {['React + Vite', 'Leaflet', 'Flask API', 'GeoPandas', 'Rasterio', 'QGIS 3.44', 'MySQL'].map((tech) => (
                  <span className="tech-pill" key={tech}>{tech}</span>
                ))}
              </div>

              <p className="about-note">
                <strong>Note:</strong> OpenStreetMap excludes some local/village streets; district PCA worker figures cover pre-2019 undivided Tirunelveli; WorldPop 2020 values are modelled estimates.
              </p>
            </section>


          </>
        )}
        </div>

        <footer>
          Infrastructure Structure Manager | Academic Project 2026–2027
        </footer>
      </main>
    </div>
  )
}

export default App