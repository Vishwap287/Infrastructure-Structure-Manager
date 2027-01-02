import { useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, GeoJSON, ImageOverlay, Popup, useMapEvents } from 'react-leaflet'

// South-west and north-east corners of gap.png / priority.png
const overlayBounds = [[8.13956, 77.16544], [8.9606, 77.98385]]

function PriorityClickInspector({ onPick }) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng)
    }
  })
  return null
}

function Priority({ hospitals, boundary }) {
  const [picked, setPicked] = useState(null)
  const [loading, setLoading] = useState(false)

  function handlePick(lat, lng) {
    const apiBase = import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000'
    setLoading(true)
    fetch(`${apiBase}/api/point-info?lat=${lat}&lng=${lng}`)
      .then((res) => {
        if (!res.ok) throw new Error('API error ' + res.status)
        return res.json()
      })
      .then((data) => {
        setPicked(data)
        setLoading(false)
      })
      .catch(() => {
        setPicked({
          lat: Number(lat.toFixed(5)),
          lng: Number(lng.toFixed(5)),
          inside_district: false,
          message: 'Start python app.py to inspect exact priority values here.'
        })
        setLoading(false)
      })
  }

  return (
    <section className="panel" style={{ margin: '24px 0' }}>
      <h3>Priority Areas</h3>
      <p style={{ marginBottom: '12px' }}>Click anywhere on the map (or any hospital marker) to view exact priority tier, access class, and distance.</p>

      <div className="priority-cards-grid" style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', margin: '14px 0' }}>
        {[
          ['#b91c1c', 'High priority', '675.52 sq km', 'about 80,000 people'],
          ['#ea580c', 'Medium priority', '193.40 sq km', 'about 45,000 people'],
          ['#eab308', 'Low priority', '701.51 sq km', 'about 2.35 lakh people']
        ].map(([color, label, area, people]) => (
          <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '14px 20px', border: `2px solid ${color}`, borderRadius: '10px' }}>
            <span style={{ width: 26, height: 26, borderRadius: 6, background: color }} />
            <span style={{ fontSize: '18px', fontWeight: 700, color: '#0f172a' }}>{label}: {area}<br />{people}</span>
          </div>
        ))}
      </div>
      <div style={{ padding: '12px 16px', marginBottom: '16px', background: '#fef3c7', borderLeft: '5px solid #f59e0b', borderRadius: '8px', fontSize: '16px', color: '#0f172a' }}>
        <strong>Rule:</strong> High = very low access and main road over 2 km away. Medium = very low access near a road, or low access over 2 km from a road. Low = low access near a road. People are WorldPop 2020 estimates. Much of the western side is hill and forest.
      </div>

      <MapContainer
        center={[8.55, 77.58]}
        zoom={9}
        preferCanvas={true}
        style={{ height: '520px', width: '100%', borderRadius: '10px' }}
      >
        <PriorityClickInspector onPick={handlePick} />
        <TileLayer
          attribution='&copy; OpenStreetMap contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ImageOverlay url="/gap.png" bounds={overlayBounds} opacity={0.82} />
        {boundary && <GeoJSON data={boundary} style={{ color: '#0f172a', weight: 2.5, fill: false }} />}
        {hospitals.map((h, i) => {
          const [lng, lat] = h.geometry.coordinates
          return (
            <CircleMarker
              key={i}
              center={[lat, lng]}
              radius={3.5}
              pathOptions={{ color: '#14532d', fillOpacity: 0.9 }}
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
            pathOptions={{ color: '#0f172a', weight: 2, fillColor: picked.priority_colour || '#4f46e5', fillOpacity: 1 }}
          >
            <Popup>
              {picked.inside_district ? (
                <>
                  <strong>{picked.priority_tier}</strong>
                  <br />
                  Access class: {picked.class_name}
                  <br />
                  Nearest hospital: {picked.distance_km ?? '—'} km
                  <br />
                  Nearest main road: {picked.road_dist_km ?? '—'} km
                </>
              ) : (
                picked.message
              )}
            </Popup>
          </CircleMarker>
        )}
      </MapContainer>

      {(loading || picked) && (
        <div className="point-inspector-card">
          {loading ? (
            <span>Reading priority raster values…</span>
          ) : picked.inside_district ? (
            <>
              <span
                className="class-badge"
                style={{
                  background: picked.priority_colour,
                  color: picked.priority_tier === 'Low priority' ? '#0f172a' : 'white'
                }}
              >
                {picked.priority_tier}
              </span>
              <span>Access: <strong>{picked.class_name}</strong></span>
              <span>Hospital: <strong>{picked.distance_km ?? '—'} km</strong></span>
              <span>Main road: <strong>{picked.road_dist_km ?? '—'} km</strong></span>
              <span className="point-coords">({picked.lat}, {picked.lng})</span>
            </>
          ) : (
            <span>{picked.message} <span className="point-coords">({picked.lat}, {picked.lng})</span></span>
          )}
        </div>
      )}
    </section>
  )
}

export default Priority
