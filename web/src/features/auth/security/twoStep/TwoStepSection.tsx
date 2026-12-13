import { useVariant } from '@/shared/lib/appearance'
import { OriginalTwoStepCard } from './original/TwoStepCard'
import { TwoStepCard } from './TwoStepCard'
import { useTwoStep } from './useTwoStep'

export function TwoStepSection() {
  const t = useTwoStep()
  return useVariant() === 'reference' ? <TwoStepCard t={t} /> : <OriginalTwoStepCard t={t} />
}
