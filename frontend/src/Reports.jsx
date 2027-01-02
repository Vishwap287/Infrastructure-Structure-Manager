import BarChart from './BarChart.jsx'

const distance = [
  ['0-2 km', '703.73', '18.1'],
  ['2-5 km', '1,589.76', '40.8'],
  ['5-10 km', '1,222.27', '31.4'],
  ['10-15 km', '279.61', '7.2'],
  ['Above 15 km', '97.23', '2.5']
]

const access = [
  ['Very High', '452.10', '11.6'],
  ['High', '704.58', '18.1'],
  ['Moderate', '1,160.80', '29.9'],
  ['Low', '765.72', '19.7'],
  ['Very Low', '804.71', '20.7']
]

const population = [
  ['Very High', '6.09', '31.7'],
  ['High', '4.31', '22.4'],
  ['Moderate', '5.19', '27.0'],
  ['Low', '2.52', '13.2'],
  ['Very Low', '1.08', '5.6']
]

const accessColors = ['#0f7b1f', '#44cc16', '#eab308', '#f97316', '#ef4444']
const distanceColors = ['#0f7b1f', '#22c55e', '#eab308', '#f97316', '#ef4444']

function ResultTable({ title, rows }) {
  return (
    <>
      <h3 style={{ marginTop: '24px' }}>{title}</h3>
      <table style={{ width: '100%', textAlign: 'left' }}>
        <thead>
          <tr><th>Class</th><th>Area (sq km)</th><th>Share (%)</th></tr>
        </thead>
        <tbody>
          {rows.map(([name, area, share]) => (
            <tr key={name}><td>{name}</td><td>{area}</td><td>{share}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function Reports({ hospitalCount, isAdmin = false }) {
  return (
    <section className="panel report" style={{ margin: '24px 0' }}>
      {isAdmin ? (
        <button className="print-button" onClick={() => window.print()}>Print / Save as PDF</button>
      ) : (
        <span className="view-only-badge" style={{ float: 'right' }}>PDF Export: Admin only</span>
      )}

      <h3>Healthcare Accessibility Report: Tirunelveli District</h3>
      <p>Hospitals mapped from OpenStreetMap: {hospitalCount}</p>

      <ResultTable title="Straight-line distance to the nearest hospital" rows={distance} />
      <BarChart
        items={distance.map(([label, area, share], i) => ({
          label,
          value: Number(share),
          display: `${area} km² (${share}%)`,
          color: distanceColors[i]
        }))}
      />

      <ResultTable title="Accessibility classes (equal-weight overlay)" rows={access} />
      <BarChart
        items={access.map(([label, area, share], i) => ({
          label,
          value: Number(share),
          display: `${area} km² (${share}%)`,
          color: accessColors[i]
        }))}
      />

      <h3 style={{ marginTop: '24px' }}>Estimated population by access class (WorldPop 2020 — Modelled Estimate)</h3>
      <p style={{ fontSize: '13px', color: '#475569', marginBottom: '10px' }}>
        <strong>Note:</strong> WorldPop 2020 (<strong>19.19 lakh</strong>) is a <em>modelled satellite estimate</em>, kept separate from the official <strong>Census 2011</strong> village total (<strong>16.92 lakh</strong> in Village Analysis).
      </p>
      <table style={{ width: '100%', textAlign: 'left' }}>
        <thead>
          <tr><th>Class</th><th>People (lakh)</th><th>Share (%)</th></tr>
        </thead>
        <tbody>
          {population.map(([name, people, share]) => (
            <tr key={name}><td>{name}</td><td>{people}</td><td>{share}</td></tr>
          ))}
        </tbody>
      </table>
      <BarChart
        items={population.map(([label, people, share], i) => ({
          label,
          value: Number(share),
          display: `${people} lakh (${share}%)`,
          color: accessColors[i]
        }))}
      />

      <h3 style={{ marginTop: '24px' }}>Summary</h3>
      <p>
        29.7% of the district has high or very high accessibility, 29.9% moderate,
        and 40.4% low or very low. About 3.60 lakh people (18.8%) live in the low or very low areas.
      </p>

      <h3 style={{ marginTop: '16px' }}>Area &amp; Data Limitations</h3>
      <p>
        OpenStreetMap data may be incomplete, raster distances in this report are straight-line, and WorldPop 2020 figures are modelled estimates (not census counts). Small area differences reflect source boundaries and 100 m pixel masks: OSM district boundary <strong>3,892.47 km²</strong>, 293 SOI village polygons <strong>3,891.29 km²</strong> (-0.03%), distance raster <strong>3,892.60 km²</strong>, and accessibility overlay raster <strong>3,887.91 km²</strong>.
      </p>
    </section>
  )
}

export default Reports