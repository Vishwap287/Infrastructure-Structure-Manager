function BarChart({ title, subtitle, items, unit = '%' }) {
  const max = Math.max(...items.map((item) => item.value), 1)

  return (
    <div className="bar-chart">
      {title && <h4>{title}</h4>}
      {subtitle && <p className="bar-chart-sub">{subtitle}</p>}
      <div className="bar-list">
        {items.map((item) => {
          const width = `${Math.max((item.value / max) * 100, item.value > 0 ? 2 : 0)}%`
          return (
            <div className="bar-row" key={item.label}>
              <div className="bar-meta">
                <span className="bar-label">{item.label}</span>
                <span className="bar-value">
                  {item.display ?? `${item.value}${unit}`}
                </span>
              </div>
              <div className="bar-track">
                <div
                  className="bar-fill"
                  style={{ width, background: item.color || '#4f46e5' }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default BarChart
