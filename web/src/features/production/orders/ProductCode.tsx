import { useProducts } from '@/domain/clients/clientBook'

export function ProductCode({ code, spelled }: { code: string; spelled?: boolean }) {
  const name = useProducts().find((p) => p.id === code)?.n
  if (!name || name === code) return <>{code}</>
  return spelled ? <>{`${code} · ${name}`}</> : <abbr title={name}>{code}</abbr>
}
