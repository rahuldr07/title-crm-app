import { useProducts } from '@/domain/clients/clientBook'

export function ProductCode({ code }: { code: string }) {
  const name = useProducts().find((p) => p.id === code)?.n
  if (!name || name === code) return <>{code}</>
  return <abbr title={name}>{code}</abbr>
}
