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

  // Stay logged in while this browser tab is open
  const [loggedIn, setLoggedIn] = useState(
    () => sessionStorage.getItem('admin') === 'yes'
  )

  function login() {
    sessionStorage.setItem('admin', 'yes')
    setLoggedIn(true)
  }

  function logout() {
    sessionStorage.removeItem('admin')
    setActivePage('Dashboard')
    setLoggedIn(false)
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
    { label: 'Hospital Distribution', target: 'Hospital Infrastructure' },
    { label: 'Hospital Accessibility', target: 'Accessibility Analysis' },
    { label: 'Road Connectivity', target: 'Road Infrastructure' },
    { label: 'Infrastructure Gap Analysis', target: 'Priority Areas' }
  ]

  function navigateTo(page) {
    setActivePage(page)
    setMenuOpen(false)
  }

  const roadKmDisplay = summary?.road_total_km
    ? Math.round(summary.road_total_km).toLocaleString('en-IN')
    : '2,450'

  if (!loggedIn) return <Login onLogin={login} />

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
          <button type="button" className="admin" onClick={logout}>
            Admin <span className="admin-divider">|</span> Logout
          </button>
        </header>

        {hospitalNotice && (
          <p style={{ color: '#b45309', background: '#fef3c7', padding: '10px 14px', borderRadius: '8px', marginBottom: '16px', fontSize: '13px' }}>
            {hospitalNotice}
          </p>
        )}

        {activePage === 'Hospital Infrastructure' ? (
          <Hospitals hospitals={hospitals} boundary={boundary} />
        ) : activePage === 'Road Infrastructure' ? (
          <Roads boundary={boundary} />
        ) : activePage === 'Accessibility Analysis' ? (
          <Accessibility hospitals={hospitals} boundary={boundary} />
        ) : activePage === 'Village Analysis' ? (
          <VillageAnalysis boundary={boundary} />
        ) : activePage === 'Priority Areas' ? (
          <Priority hospitals={hospitals} boundary={boundary} />
        ) : activePage === 'Reports' ? (
          <Reports hospitalCount={hospitals.length} />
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
            <span>Hospital Facilities</span>
            <h2>{summary?.hospital_count || hospitals.length || '--'}</h2>
            <small>From OpenStreetMap →</small>
          </button>

          <button type="button" className="stat-card" onClick={() => navigateTo('Road Infrastructure')}>
            <span>Road Network</span>
            <h2>{roadKmDisplay}</h2>
            <small>{summary ? 'km live from API →' : 'km of main roads →'}</small>
          </button>

          <button type="button" className="stat-card" onClick={() => navigateTo('Accessibility Analysis')}>
            <span>Accessibility Gaps</span>
            <h2>40.4%</h2>
            <small>Area with low or very low access →</small>
          </button>

          <button type="button" className="stat-card" onClick={() => navigateTo('Priority Areas')}>
            <span>Priority Areas</span>
            <h2>1,570</h2>
            <small>sq km to examine first →</small>
          </button>
        </section>

      
<section className="content-grid">
  <div className="panel map-panel">
    <h3>District Infrastructure Map</h3>
    <p>Hospital locations and road connectivity</p>

    <MapContainer
      center={[8.7139, 77.7567]}
      zoom={10}
      minZoom={9}
      maxBounds={[[8.05, 77.0], [9.05, 78.1]]}
      maxBoundsViscosity={1.0}
      scrollWheelZoom={true}
      style={{
        height: '320px',
        width: '100%',
        borderRadius: '10px'
      }}
    >
      <TileLayer
        attribution='&copy; OpenStreetMap contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {boundary && (
        <GeoJSON
          data={boundary}
          style={{ color: '#0f172a', weight: 2, fill: false }}
        />
      )}

      {hospitals.map((hospital, i) => {
        const [lng, lat] = hospital.geometry.coordinates
        return (
          <CircleMarker
            key={i}
            center={[lat, lng]}
            radius={5}
            pathOptions={{ color: '#dc2626', fillOpacity: 0.8 }}
          >
            <Popup>{hospital.properties.name || 'Unnamed hospital'}</Popup>
          </CircleMarker>
        )
      })}
    </MapContainer>
  </div>

  <div className="panel">
    <h3>Analysis Modules</h3>
    <p>Project analysis progress — click to open</p>

    {analysisModules.map((mod) => (
      <button
        type="button"
        className="module-item module-link"
        key={mod.label}
        onClick={() => navigateTo(mod.target)}
      >
        <span>{mod.label}</span>
        <span className="done">Completed</span>
      </button>
    ))}
  </div>
</section>

<section className="panel" style={{ marginTop: '20px' }}>
  <h3>Accessibility Class Distribution</h3>
  <p>Share of Tirunelveli District area by composite accessibility class (QGIS equal-weight overlay)</p>
  <BarChart items={accessSummary} />
</section>


          </>
        )}

        <footer>
          Infrastructure Structure Manager | Academic Project 2026–2027
        </footer>
      </main>
    </div>
  )
}

export default App