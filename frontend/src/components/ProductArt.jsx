// Products have no photos in the demo data, so each category gets a drawn icon on a soft tinted tile.
const PATHS = {
  audio: <><path d="M3 14v-2a9 9 0 0 1 18 0v2" /><rect x="3" y="14" width="4" height="7" rx="1.5" /><rect x="17" y="14" width="4" height="7" rx="1.5" /></>,
  watch: <><rect x="6" y="6" width="12" height="12" rx="3" /><path d="M9 6V2h6v4M9 18v4h6v-4M12 10v2l1.5 1.5" /></>,
  bag: <><path d="M6 8a6 6 0 0 1 12 0v12H6z" /><path d="M9 8V6a3 3 0 0 1 6 0v2M9 14h6" /></>,
  home: <><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-5h4v5" /></>,
  plug: <><path d="M9 2v5M15 2v5" /><path d="M6 7h12v4a6 6 0 0 1-12 0z" /><path d="M12 17v5" /></>,
  book: <><path d="M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z" /><path d="M20 4h-4a2 2 0 0 0-2 2" /><path d="M20 4v14h-6" /></>,
  box: <><path d="m3 7 9-4 9 4-9 4z" /><path d="M3 7v10l9 4 9-4V7M12 11v10" /></>,
}
const HUES = { audio: 232, watch: 262, bag: 200, home: 160, plug: 290, book: 20, box: 220 }

export default function ProductArt({ product, size = 'md' }) {
  const icon = product.category_icon || 'box'
  if (product.image) {
    return <div className={`art art-${size}`}><img src={product.image} alt="" loading="lazy" /></div>
  }
  return (
    <div className={`art art-${size}`} style={{ '--hue': HUES[icon] ?? 230 }} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
        {PATHS[icon] || PATHS.box}
      </svg>
    </div>
  )
}

export function CategoryIcon({ icon, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[icon] || PATHS.box}
    </svg>
  )
}
