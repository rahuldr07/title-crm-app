import { useState } from 'react'
import { COMPANY_NAME, LOGO_HEIGHT, LOGO_URL } from '@/data/brand'

export function Mark() {
  const [broken, setBroken] = useState(false)
  return LOGO_URL && !broken ? (
    <img className="si-logo" src={LOGO_URL} alt={COMPANY_NAME} height={LOGO_HEIGHT} onError={() => setBroken(true)} />
  ) : (
    <div className="si-wordmark">{COMPANY_NAME}</div>
  )
}
