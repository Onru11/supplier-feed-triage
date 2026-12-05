/**
 * Visual marks with no external assets.
 * The logo is provisional and lives only in this file so it is trivial to replace.
 */

export function Logo({ size = 32 }: { size?: number }) {
  // Three supplier feeds as bars; the short one is the signal worth looking at.
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="logo">
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <rect x="8" y="9" width="16" height="3" rx="1.5" fill="#fff" />
      <rect x="8" y="14.5" width="9" height="3" rx="1.5" fill="var(--logo-signal)" />
      <rect x="8" y="20" width="13" height="3" rx="1.5" fill="#fff" opacity="0.75" />
    </svg>
  )
}

function hue(name: string): number {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  // Muted hues away from the semantic reds and greens, so a supplier never reads as a status.
  const palette = [200, 215, 230, 250, 265, 285, 190, 175]
  return palette[h % palette.length]
}

/** Monogram disc for a supplier. Same name, same color, every time. */
export function SupplierMark({ name, size = 24 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('')
  const h = hue(name)
  return (
    <span
      className="mono-mark"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        background: `hsl(${h} 32% 92%)`,
        color: `hsl(${h} 40% 30%)`,
      }}
    >
      {initials}
    </span>
  )
}

export function Supplier({ name }: { name: string }) {
  return (
    <span className="supplier">
      <SupplierMark name={name} />
      <span>{name}</span>
    </span>
  )
}
