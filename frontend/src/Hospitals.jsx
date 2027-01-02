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

export default function Hospitals({ hospitals, boundary, isAdmin = false, customHospitals = [], onSaveCustom }) {
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [mapTarget, setMapTarget] = useState(null)
  const [showAdd, setShowAdd] = useState(false)
  const [newName, setNewName] = useState('')
  const [newLat, setNewLat] = useState('')
  const [newLng, setNewLng] = useState('')
  const [formError, setFormError] = useState('')

  function handleAddHospital(e) {
    e.preventDefault()
    const lat = Number(newLat)
    const lng = Number(newLng)
    if (!newName.trim()) {
      setFormError('Enter a hospital name.')
      return
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 8.05 || lat > 9.05 || lng < 77.0 || lng > 78.1) {
      setFormError('Enter valid Tirunelveli coordinates (Lat 8.05–9.05, Lng 77.00–78.10).')
      return
    }
    const entry = {
      type: 'Feature',
      properties: { name: newName.trim(), isCustom: true, customId: String(Date.now()) },
      geometry: { type: 'Point', coordinates: [lng, lat] }
    }
    onSaveCustom?.([...customHospitals, entry])
    setNewName('')
    setNewLat('')
    setNewLng('')
    setFormError('')
    setShowAdd(false)
  }

  function handleDeleteCustom(customId) {
    onSaveCustom?.(customHospitals.filter((h) => h.properties.customId !== customId))
    setSelectedId(null)
  }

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
          {isAdmin ? (
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => { setShowAdd((v) => !v); setFormError('') }}
              >
                {showAdd ? 'Cancel' : '+ Add Hospital'}
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={matches.length === 0}
                onClick={() => exportCsv(matches)}
              >
                Export CSV ({matches.length})
              </button>
            </>
          ) : (
            <span className="view-only-badge">View-only mode</span>
          )}
        </div>
      </div>

      {isAdmin && showAdd && (
        <form className="admin-manage-box" onSubmit={handleAddHospital}>
          <strong>Add Hospital (Admin session entry — does not modify OSM file)</strong>
          <div className="admin-form-grid">
            <input
              type="text"
              placeholder="Hospital name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <input
              type="number"
              step="any"
              placeholder="Latitude (e.g. 8.7139)"
              value={newLat}
              onChange={(e) => setNewLat(e.target.value)}
            />
            <input
              type="number"
              step="any"
              placeholder="Longitude (e.g. 77.7567)"
              value={newLng}
              onChange={(e) => setNewLng(e.target.value)}
            />
            <button type="submit" className="btn-primary">Save</button>
          </div>
          {formError && <p style={{ color: '#dc2626', fontSize: '12px', marginTop: '6px' }}>{formError}</p>}
        </form>
      )}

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
                Source: {h.properties.isCustom ? 'Admin Added (session)' : 'OpenStreetMap'}
                <br />
                Lat: {lat.toFixed(5)}, Lng: {lng.toFixed(5)}
                <br />
                <a
                  href={`https://www.google.com/maps?q=${lat},${lng}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open in Google Maps →
                </a>
              </Popup>
            </CircleMarker>
          )
        })}
      </MapContainer>

      <div style={{ maxHeight: '45vh', overflowY: 'auto' }}>
        <table className="hospital-table" style={{ width: '100%', textAlign: 'left' }}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Source</th>
              <th>Latitude</th>
              <th>Longitude</th>
              {isAdmin && <th>Action</th>}
            </tr>
          </thead>
          <tbody>
            {matches.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 5 : 4} style={{ textAlign: 'center', color: '#64748b', padding: '20px' }}>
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
                  <td>{h.properties.isCustom ? 'Admin Added' : 'OSM'}</td>
                  <td>{h.geometry.coordinates[1].toFixed(5)}</td>
                  <td>{h.geometry.coordinates[0].toFixed(5)}</td>
                  {isAdmin && (
                    <td>
                      {h.properties.isCustom ? (
                        <button
                          type="button"
                          className="btn-danger-sm"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleDeleteCustom(h.properties.customId)
                          }}
                        >
                          Delete
                        </button>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: '12px' }}>OSM locked</span>
                      )}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
