import { MapContainer, TileLayer, CircleMarker, GeoJSON, ImageOverlay } from 'react-leaflet'

// South-west and north-east corners of priority.png
const overlayBounds = [[8.13956, 77.16544], [8.9606, 77.98385]]

function Priority({ hospitals, boundary }) {
  return (
    <section className="panel" style={{ margin: '24px 0' }}>
      <h3>Priority Areas</h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', margin: '14px 0' }}>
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
        <TileLayer
          attribution='&copy; OpenStreetMap contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ImageOverlay url="/gap.png" bounds={overlayBounds} opacity={0.82} />
        {boundary && <GeoJSON data={boundary} style={{ color: '#0f172a', weight: 2.5, fill: false }} />}
        {hospitals.map((h, i) => (
          <CircleMarker
            key={i}
            center={[h.geometry.coordinates[1], h.geometry.coordinates[0]]}
            radius={3}
            pathOptions={{ color: '#14532d', fillOpacity: 0.9 }}
          />
        ))}
      </MapContainer>
    </section>
  )
}

export default Priority