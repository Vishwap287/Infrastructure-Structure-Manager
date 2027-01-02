import { useEffect, useMemo, useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, GeoJSON, ImageOverlay, Popup, useMapEvents } from 'react-leaflet'

// Straight-line distance in km (accurate enough for one district)
function distanceKm(lat1, lng1, lat2, lng2) {
  const x = (lng2 - lng1) * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180)
  const y = lat2 - lat1
  return 111.2 * Math.sqrt(x * x + y * y)
}

// Ray casting: a point is inside if a line from it crosses the edges an odd number of times
function inPolygon(lat, lng, rings) {
  let inside = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
        inside = !inside
      }
    }
  }
  return inside
}

// Sample the district on a grid (about 1 km apart) and find the nearest hospital for each point
function sampleDistrict(boundary, hospitals) {
  const geometry = boundary?.features?.[0]?.geometry
  if (!geometry || !geometry.type.includes('Polygon') || hospitals.length === 0) return []

  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  const points = []

  for (let lat = 8.05; lat <= 9.05; lat += 0.01) {
    for (let lng = 77.0; lng <= 78.1; lng += 0.01) {
      if (!polygons.some((rings) => inPolygon(lat, lng, rings))) continue

      let nearest = Infinity
      for (const h of hospitals) {
        const [hLng, hLat] = h.geometry.coordinates
        nearest = Math.min(nearest, distanceKm(lat, lng, hLat, hLng))
      }
      points.push({ lat, lng, nearest })
    }
  }
  return points
}

// Default fallback values from QGIS (access_class.tif)
const defaultClasses = [
  { name: 'Very High', colour: '#0f7b1f', area: 452.1, share: 11.6 },
  { name: 'High', colour: '#44ff16', area: 704.58, share: 18.1 },
  { name: 'Moderate', colour: '#ffeb00', area: 1160.8, share: 29.9 },
  { name: 'Low', colour: '#ff9b00', area: 765.72, share: 19.7 },
  { name: 'Very Low', colour: '#ff2d2d', area: 804.71, share: 20.7 }
]

// South-west and north-east corners of accessibility.png
const overlayBounds = [[8.13956, 77.16544], [8.9606, 77.98385]]

function MapClickInspector({ onPick }) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng)
    }
  })
  return null
}

function AccessibilityMap({ hospitals, boundary }) {
  const [classes, setClasses] = useState(defaultClasses)
  const [distStats, setDistStats] = useState(null)
  const [sourceNote, setSourceNote] = useState('')
  const [picked, setPicked] = useState(null)
  const [loadingPoint, setLoadingPoint] = useState(false)

  useEffect(() => {
    const apiBase = import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000'
    fetch(`${apiBase}/api/accessibility`)
      .then((res) => {
        if (!res.ok) throw new Error('API error ' + res.status)
        return res.json()
      })
      .then((data) => {
        if (data.classes?.length) setClasses(data.classes)
        if (data.distance_stats) setDistStats(data.distance_stats)
        setSourceNote('Live values calculated from access_class.tif via rasterio.')
      })
      .catch(() => {
        setSourceNote('Showing saved QGIS values (start python app.py for live raster stats and click inspection).')
      })
  }, [])

  function handlePick(lat, lng) {
    const apiBase = import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000'
    setLoadingPoint(true)
    fetch(`${apiBase}/api/point-info?lat=${lat}&lng=${lng}`)
      .then((res) => {
        if (!res.ok) throw new Error('API error ' + res.status)
        return res.json()
      })
      .then((data) => {
        setPicked(data)
        setLoadingPoint(false)
      })
      .catch(() => {
        setPicked({
          lat: Number(lat.toFixed(5)),
          lng: Number(lng.toFixed(5)),
          inside_district: false,
          message: 'Start python app.py to inspect exact raster values at this point.'
        })
        setLoadingPoint(false)
      })
  }

  return (
    <section className="panel" style={{ margin: '24px 0' }}>
      <h3>Healthcare Accessibility</h3>
      <p>Equal-weight overlay of hospital distance, road distance, density and Thiessen area. Click anywhere on the map to inspect exact values.</p>

      {sourceNote && (
        <p className="filter-summary" style={{ marginTop: '-10px', marginBottom: '12px' }}>
          {sourceNote}
        </p>
      )}

      {distStats && (
        <div className="raster-kpi-row">
          <span>Nearest hospital distance (raster):</span>
          <strong>Min {distStats.min_km} km</strong>
          <strong>Mean {distStats.mean_km} km</strong>
          <strong>Max {distStats.max_km} km</strong>
        </div>
      )}

      <MapContainer
        center={[8.55, 77.58]}
        zoom={9}
        preferCanvas={true}
        style={{ height: '480px', width: '100%', borderRadius: '10px' }}
      >
        <MapClickInspector onPick={handlePick} />
        <TileLayer
          attribution='&copy; OpenStreetMap contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ImageOverlay url="/accessibility.png" bounds={overlayBounds} opacity={0.7} />
        {boundary && <GeoJSON data={boundary} style={{ color: '#0f172a', weight: 2, fill: false }} />}
        {hospitals.map((h, i) => {
          const [lng, lat] = h.geometry.coordinates
          return (
            <CircleMarker
              key={i}
              center={[lat, lng]}
              radius={4}
              pathOptions={{ color: '#7c2d12', fillOpacity: 0.9 }}
            >
              <Popup>
                <strong>{h.properties.name || 'Unnamed hospital'}</strong>
                <br />
                {h.properties.isCustom ? 'Admin Added (session)' : 'OpenStreetMap Hospital'}
                <br />
                {lat.toFixed(5)}, {lng.toFixed(5)}
              </Popup>
            </CircleMarker>
          )
        })}
        {picked && (
          <CircleMarker
            center={[picked.lat, picked.lng]}
            radius={8}
            pathOptions={{ color: '#1e1b4b', weight: 2, fillColor: picked.class_colour || '#4f46e5', fillOpacity: 1 }}
          >
            <Popup>
              {picked.inside_district ? (
                <>
                  <strong>{picked.class_name}</strong>
                  <br />
                  Score: {picked.score ?? '—'} / 5
                  <br />
                  Nearest hospital: {picked.distance_km ?? '—'} km
                  <br />
                  Nearest main road: {picked.road_dist_km ?? '—'} km
                  <br />
                  Priority: <b>{picked.priority_tier ?? '—'}</b>
                </>
              ) : (
                picked.message
              )}
            </Popup>
          </CircleMarker>
        )}
      </MapContainer>

      {(loadingPoint || picked) && (
        <div className="point-inspector-card">
          {loadingPoint ? (
            <span>Reading raster values…</span>
          ) : picked.inside_district ? (
            <>
              <span className="class-badge" style={{ background: picked.class_colour, color: picked.class_code === 2 || picked.class_code === 3 ? '#0f172a' : 'white' }}>
                {picked.class_name}
              </span>
              <span>Score: <strong>{picked.score ?? '—'} / 5.00</strong></span>
              <span>Nearest hospital: <strong>{picked.distance_km ?? '—'} km</strong></span>
              {picked.road_dist_km != null && (
                <span>Nearest main road: <strong>{picked.road_dist_km} km</strong></span>
              )}
              {picked.priority_tier && (
                <span className="class-badge" style={{ background: picked.priority_colour, color: picked.priority_tier === 'Low priority' ? '#0f172a' : 'white' }}>
                  {picked.priority_tier}
                </span>
              )}
              <span className="point-coords">({picked.lat}, {picked.lng})</span>
            </>
          ) : (
            <span>{picked.message} <span className="point-coords">({picked.lat}, {picked.lng})</span></span>
          )}
        </div>
      )}

      <table style={{ width: '100%', marginTop: '16px', textAlign: 'left' }}>
        <thead>
          <tr><th>Class</th><th>Area (km²)</th><th>Share (%)</th></tr>
        </thead>
        <tbody>
          {classes.map((c) => (
            <tr key={c.name}>
              <td>
                <span style={{ display: 'inline-block', width: 14, height: 14, marginRight: 8, background: c.colour }} />
                {c.name}
              </td>
              <td>{c.area.toFixed(2)}</td>
              <td>{c.share.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function DistanceGaps({ hospitals, boundary }) {
  const [limit, setLimit] = useState(5)
  const points = useMemo(() => sampleDistrict(boundary, hospitals), [boundary, hospitals])
  const gaps = points.filter((p) => p.nearest > limit)
  const percent = points.length ? ((gaps.length / points.length) * 100).toFixed(1) : '--'

  return (
    <section className="panel" style={{ margin: '24px 0' }}>
      <h3>Distance Gaps</h3>
      <p>
        {points.length
          ? `${percent}% of the district is more than ${limit} km (straight line) from a hospital.`
          : 'Waiting for the district boundary...'}
      </p>

      <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
        {[3, 5, 10].map((km) => (
          <button
            key={km}
            onClick={() => setLimit(km)}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              border: '1px solid #4f46e5',
              background: limit === km ? '#4f46e5' : 'white',
              color: limit === km ? 'white' : '#4f46e5',
              cursor: 'pointer'
            }}
          >
            {km} km
          </button>
        ))}
      </div>

      <MapContainer
        center={[8.6, 77.6]}
        zoom={9}
        preferCanvas={true}
        style={{ height: '480px', width: '100%', borderRadius: '10px' }}
      >
        <TileLayer
          attribution='&copy; OpenStreetMap contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {boundary && <GeoJSON data={boundary} style={{ color: '#0f172a', weight: 2, fill: false }} />}
        {gaps.map((p) => (
          <CircleMarker
            key={`${p.lat}-${p.lng}`}
            center={[p.lat, p.lng]}
            radius={3}
            pathOptions={{ stroke: false, fillColor: '#f59e0b', fillOpacity: 0.6 }}
          >
            <Popup>
              <strong>Distance Gap (&gt; {limit} km)</strong>
              <br />
              Nearest hospital: {p.nearest.toFixed(2)} km (straight line)
              <br />
              {p.lat.toFixed(4)}, {p.lng.toFixed(4)}
            </Popup>
          </CircleMarker>
        ))}
        {hospitals.map((h, i) => {
          const [lng, lat] = h.geometry.coordinates
          return (
            <CircleMarker
              key={i}
              center={[lat, lng]}
              radius={3.5}
              pathOptions={{ color: '#dc2626', fillOpacity: 0.9 }}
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
    </section>
  )
}

function Accessibility(props) {
  return (
    <>
      <AccessibilityMap {...props} />
      <DistanceGaps {...props} />
    </>
  )
}

export default Accessibility