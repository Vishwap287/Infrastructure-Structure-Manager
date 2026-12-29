import { useEffect, useMemo, useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, Popup, GeoJSON, useMap } from 'react-leaflet'

const DEFAULT_CENTER = [8.55, 77.6]
const DEFAULT_ZOOM = 9

function MapController({ target }) {
  const map = useMap()

  useEffect(() => {
    if (target) {
      map.flyTo(target.center, target.zoom, { duration: 0.6 })
    }
  }, [map, target])

  return null
}

function escapeCsv(value) {
  const text = String(value ?? '')
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

function exportCsv(rows) {
  const header = 'Name,Latitude,Longitude'
  const lines = rows.map((h) => {
    const [lng, lat] = h.geometry.coordinates
    const name = h.properties.name || 'Unnamed hospital'
    return `${escapeCsv(name)},${lat.toFixed(6)},${lng.toFixed(6)}`
  })
  const blob = new Blob([[header, ...lines].join('\n')], {
    type: 'text/csv;charset=utf-8;'
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'tirunelveli_hospitals.csv'
  link.click()
  URL.revokeObjectURL(url)
}

export default function Hospitals({ hospitals, boundary }) {
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [mapTarget, setMapTarget] = useState(null)

  const items = useMemo(
    () =>
      hospitals.map((h, index) => ({
        ...h,
        _id: index
      })),
    [hospitals]
  )

  const matches = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return items
    return items.filter((h) =>
      (h.properties.name || 'Unnamed hospital').toLowerCase().includes(query)
    )
  }, [items, search])

  const selected = matches.find((h) => h._id === selectedId) || null

  function selectHospital(h) {
    const [lng, lat] = h.geometry.coordinates
    setSelectedId(h._id)
    setMapTarget({ center: [lat, lng], zoom: 14, seq: Date.now() })
  }

  function resetView() {
    setSelectedId(null)
    setMapTarget({ center: DEFAULT_CENTER, zoom: DEFAULT_ZOOM, seq: Date.now() })
  }

  return (
    <section className="panel" style={{ margin: '24px 0' }}>
      <div className="hospital-header">
        <div>
          <h3>Hospitals ({matches.length}{matches.length !== items.length ? ` of ${items.length}` : ''})</h3>
          <p className="filter-summary" style={{ marginBottom: 0 }}>
            Click a row or map marker to zoom in and view details.
          </p>
        </div>
        <div className="hospital-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={resetView}
          >
            Reset map
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={matches.length === 0}
            onClick={() => exportCsv(matches)}
          >
            Export CSV ({matches.length})
          </button>
        </div>
      </div>

      <div className="hospital-search-row">
        <input
          type="search"
          placeholder="Search by hospital name"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setSearch('')}
          >
            Clear
          </button>
        )}
      </div>

      {selected && (
        <div className="selected-banner">
          <div>
            <strong>{selected.properties.name || 'Unnamed hospital'}</strong>
            <span>
              {selected.geometry.coordinates[1].toFixed(5)}, {selected.geometry.coordinates[0].toFixed(5)}
            </span>
          </div>
          <a
            href={`https://www.google.com/maps?q=${selected.geometry.coordinates[1]},${selected.geometry.coordinates[0]}`}
            target="_blank"
            rel="noreferrer"
          >
            Open in Google Maps →
          </a>
        </div>
      )}

      <MapContainer
        center={DEFAULT_CENTER}
        zoom={DEFAULT_ZOOM}
        minZoom={9}
        maxBounds={[[8.05, 77.0], [9.05, 78.1]]}
        maxBoundsViscosity={1.0}
        preferCanvas={true}
        style={{ height: '380px', width: '100%', borderRadius: '10px', marginBottom: '16px' }}
      >
        <MapController target={mapTarget} />
        <TileLayer
          attribution='&copy; OpenStreetMap contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {boundary && (
          <GeoJSON data={boundary} style={{ color: '#0f172a', weight: 2, fill: false }} />
        )}
        {matches.map((h) => {
          const [lng, lat] = h.geometry.coordinates
          const isSelected = h._id === selectedId
          return (
            <CircleMarker
              key={h._id}
              center={[lat, lng]}
              radius={isSelected ? 9 : 5}
              pathOptions={
                isSelected
                  ? { color: '#1e1b4b', weight: 2, fillColor: '#4f46e5', fillOpacity: 0.95 }
                  : { color: '#dc2626', weight: 1, fillColor: '#ef4444', fillOpacity: 0.8 }
              }
              eventHandlers={{ click: () => selectHospital(h) }}
            >
              <Popup>
                <strong>{h.properties.name || 'Unnamed hospital'}</strong>
                <br />
                {lat.toFixed(5)}, {lng.toFixed(5)}
              </Popup>
            </CircleMarker>
          )
        })}
      </MapContainer>

      <div style={{ maxHeight: '45vh', overflowY: 'auto' }}>
        <table className="hospital-table" style={{ width: '100%', textAlign: 'left' }}>
          <thead>
            <tr><th>Name</th><th>Latitude</th><th>Longitude</th></tr>
          </thead>
          <tbody>
            {matches.length === 0 ? (
              <tr>
                <td colSpan={3} style={{ textAlign: 'center', color: '#64748b', padding: '20px' }}>
                  No hospitals match "{search}".
                </td>
              </tr>
            ) : (
              matches.map((h) => (
                <tr
                  key={h._id}
                  className={h._id === selectedId ? 'selected' : ''}
                  onClick={() => selectHospital(h)}
                >
                  <td>{h.properties.name || 'Unnamed hospital'}</td>
                  <td>{h.geometry.coordinates[1].toFixed(5)}</td>
                  <td>{h.geometry.coordinates[0].toFixed(5)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
