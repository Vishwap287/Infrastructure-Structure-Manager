import { useMemo, useState, useEffect } from 'react'
import { MapContainer, TileLayer, GeoJSON } from 'react-leaflet'
import BarChart from './BarChart.jsx'

// Road classes measured in QGIS data (EPSG:32643). Divided roads count each side.
const classes = [
  { key: 'trunk', label: 'Trunk (highways)', color: '#dc2626' },
  { key: 'primary', label: 'Primary', color: '#ea580c' },
  { key: 'secondary', label: 'Secondary', color: '#7c3aed' },
  { key: 'tertiary', label: 'Tertiary', color: '#2563eb' }
]

const ALL_KEYS = classes.map((c) => c.key)

const colorOf = (type) =>
  classes.find((c) => c.key === type)?.color || '#dc2626'

export default function Roads({ boundary }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [visible, setVisible] = useState(ALL_KEYS)

  useEffect(() => {
    const apiBase = import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000'

    fetch(`${apiBase}/api/roads`)
      .then((res) => {
        if (!res.ok) throw new Error('API error ' + res.status)
        return res.json()
      })
      .then(setData)
      .catch(() => setError('Could not load roads. Check that python app.py is running.'))
  }, [])

  const kmOf = (type) => data?.lengths_km[type] ?? 0

  function toggleClass(key) {
    setVisible((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    )
  }

  const filteredRoads = useMemo(() => {
    if (!data?.roads) return null
    return {
      ...data.roads,
      features: data.roads.features.filter((f) =>
        visible.includes(f.properties.highway)
      )
    }
  }, [data, visible])

  const shownKm = visible.reduce((sum, key) => sum + kmOf(key), 0)

  const chartItems = classes.map((c) => {
    const km = kmOf(c.key)
    const share = data?.total_km ? ((km / data.total_km) * 100).toFixed(1) : '0.0'
    return {
      label: c.label,
      value: km,
      display: data ? `${km.toLocaleString('en-IN')} km (${share}%)` : '...',
      color: c.color
    }
  })

  return (
    <section className="panel" style={{ margin: '24px 0' }}>
      <h3>Main Road Network</h3>
      <p>
        About {data ? data.total_km.toLocaleString('en-IN') : '...'} km of main roads from OpenStreetMap. Village and local roads are not included.
      </p>
      {error && <p style={{ color: '#dc2626' }}>{error}</p>}

      <div className="filter-pills">
        <button
          type="button"
          className={visible.length === ALL_KEYS.length ? 'filter-pill active' : 'filter-pill'}
          onClick={() => setVisible(ALL_KEYS)}
        >
          All ({data ? data.total_km.toLocaleString('en-IN') : '...'} km)
        </button>
        {classes.map((c) => {
          const active = visible.includes(c.key)
          return (
            <button
              type="button"
              key={c.key}
              className={active ? 'filter-pill active' : 'filter-pill'}
              style={active ? { borderColor: c.color, background: c.color, color: 'white' } : { borderColor: c.color, color: '#0f172a' }}
              onClick={() => toggleClass(c.key)}
            >
              <span className="pill-dot" style={{ background: active ? 'white' : c.color }} />
              {c.label}
            </button>
          )
        })}
      </div>

      {data && (
        <p className="filter-summary">
          Showing {filteredRoads.features.length.toLocaleString('en-IN')} road segments ({shownKm.toFixed(1)} km selected).
        </p>
      )}

      <MapContainer
        center={[8.55, 77.6]}
        zoom={9}
        minZoom={9}
        maxBounds={[[8.05, 77.0], [9.05, 78.1]]}
        maxBoundsViscosity={1.0}
        preferCanvas={true}
        style={{ height: '450px', width: '100%', borderRadius: '10px' }}
      >
        <TileLayer
          attribution='&copy; OpenStreetMap contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {boundary && (
          <GeoJSON data={boundary} style={{ color: '#0f172a', weight: 2, fill: false }} />
        )}
        {filteredRoads && (
          <GeoJSON
            key={visible.join(',')}
            data={filteredRoads}
            style={(f) => ({ color: colorOf(f.properties.highway), weight: 3 })}
            onEachFeature={(feature, layer) => {
              const p = feature.properties || {}
              const cls = classes.find((c) => c.key === p.highway)
              const label = cls ? cls.label : (p.highway || 'Main road')
              const name = p.name && p.name.trim() ? p.name : 'Unnamed road'
              layer.bindPopup(
                `<strong>${name}</strong><br/>` +
                `Class: <b>${label}</b><br/>` +
                `OSM type: ${p.highway || '—'}`
              )
            }}
          />
        )}
      </MapContainer>

      {data && (
        <BarChart
          title="Road Length by Class"
          subtitle="Share of total main road length (EPSG:32643)"
          items={chartItems}
        />
      )}

      <table style={{ width: '100%', textAlign: 'left', marginTop: '16px' }}>
        <thead>
          <tr><th>Road type</th><th>Length (km)</th><th>Share (%)</th></tr>
        </thead>
        <tbody>
          {classes.map((c) => (
            <tr key={c.key}>
              <td><span style={{ display: 'inline-block', width: 12, height: 12, background: c.color, marginRight: 8 }} />{c.label}</td>
              <td>{data ? kmOf(c.key).toLocaleString('en-IN') : '...'}</td>
              <td>{data ? ((kmOf(c.key) / data.total_km) * 100).toFixed(1) : '...'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Lengths count each side of a divided road separately. One very short motorway section is left out of the table.</p>

      <h3 style={{ marginTop: '24px' }}>Road Connectivity</h3>
      <table style={{ width: '100%', textAlign: 'left' }}>
        <thead>
          <tr><th>Measure</th><th>Value</th><th>Meaning</th></tr>
        </thead>
        <tbody>
          <tr><td>Connected network</td><td>99.5%</td><td>Share of road length joined in one network</td></tr>
          <tr><td>Junctions</td><td>1,079</td><td>Points where three or more road links meet</td></tr>
          <tr><td>Beta index</td><td>1.41</td><td>Links per node. Above 1 means there are alternative routes</td></tr>
          <tr><td>Gamma index</td><td>0.47</td><td>47% of the most links possible</td></tr>
          <tr><td>Alpha index</td><td>0.21</td><td>21% of the most loops possible</td></tr>
        </tbody>
      </table>
      <p>Calculated from main roads only. Divided roads add small loops, so the index values may be a little high.</p>
    </section>
  )
}