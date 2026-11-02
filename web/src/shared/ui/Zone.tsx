const ZONE_NAME = { ET: 'Eastern time', IST: 'India Standard Time' } as const

export function Zone({ z }: { z: 'ET' | 'IST' }) {
  return (
    <abbr className="tf-zone" title={ZONE_NAME[z]}>
      {z}
    </abbr>
  )
}
