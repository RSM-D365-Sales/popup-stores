import { useEffect, useMemo, useState } from 'react'

/** Minimal brand shape a logo can be resolved for (Host or Event chip). */
export interface Brand {
  name: string
  code: string
  accent: string
  domain?: string
  logoUrl?: string
}

/**
 * Ordered list of logo image URLs to attempt for a brand.
 * 1. an explicit logoUrl, if set
 * 2. a proper brand logo by domain (Clearbit logo API)
 * 3. the brand's icon by domain (Google favicon service — very reliable)
 * If all fail, the component falls back to a colored monogram.
 *
 * NOTE: logos are fetched at runtime by the browser from third-party services
 * for illustration in this demo — no logo files are bundled or stored.
 */
function logoCandidates(b: Brand): string[] {
  const urls: string[] = []
  if (b.logoUrl) urls.push(b.logoUrl)
  if (b.domain) {
    urls.push(`https://logo.clearbit.com/${b.domain}`)
    urls.push(`https://www.google.com/s2/favicons?domain=${b.domain}&sz=128`)
  }
  return urls
}

interface Props {
  brand: Brand
  /** Square size in px. */
  size?: number
  /** Corner radius in px. */
  rounded?: number
  className?: string
}

export function BrandLogo({ brand, size = 52, rounded = 6, className = '' }: Props) {
  const candidates = useMemo(() => logoCandidates(brand), [brand])
  const [idx, setIdx] = useState(0)

  useEffect(() => setIdx(0), [brand.domain, brand.logoUrl])

  const exhausted = idx >= candidates.length

  if (exhausted) {
    return (
      <span
        className={`partner-logo partner-logo--mono ${className}`}
        style={{
          width: size,
          height: size,
          borderRadius: rounded,
          background: brand.accent,
          fontSize: Math.max(10, size * 0.26),
        }}
        aria-label={brand.name}
      >
        {brand.code}
      </span>
    )
  }

  return (
    <span
      className={`partner-logo ${className}`}
      style={{ width: size, height: size, borderRadius: rounded }}
      title={brand.name}
    >
      <img
        src={candidates[idx]}
        alt={`${brand.name} logo`}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setIdx((i) => i + 1)}
      />
    </span>
  )
}
