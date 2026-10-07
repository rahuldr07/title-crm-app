import { useState } from 'react'
import { COMPANY_GLYPH, COMPANY_NAME, LOGO_URL } from '@/data/brand'

export function Mark({ height, crop }: { height: number; crop?: number }) {
  const [broken, setBroken] = useState(false)
  if (LOGO_URL && !broken && crop) {
    return (
      <span className="si-logo-crop" style={{ width: crop, height }}>
        <img className="si-logo" src={LOGO_URL} alt={COMPANY_NAME} onError={() => setBroken(true)} />
      </span>
    )
  }
  return LOGO_URL && !broken ? (
    <img className="si-logo w-auto max-w-full" src={LOGO_URL} alt={COMPANY_NAME} height={height} style={{ height }} onError={() => setBroken(true)} />
  ) : (
    <div className="si-wordmark">
      <span aria-hidden="true">{COMPANY_GLYPH}</span> {COMPANY_NAME}
    </div>
  )
}
