import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Meter } from '@/shared/ui/Bar'
import type { Person } from '@/data/types'
import { recordGaps } from './personDetail'

export function PersonRecord({ person }: { person: Person }) {
  const { have, of, missing } = recordGaps(person)
  return (
    <Card>
      <CardHead title="Record" />
      <CardBody>
        <Meter value={have} max={of} tone={missing.length ? 'warn' : 'ok'} />
        <p className="mt-3 text-13">
          {missing.length ? (
            <>
              {have} of {of} details are in. Missing: <b>{missing.join(', ')}</b>.
            </>
          ) : (
            `All ${of} details are in.`
          )}
        </p>
      </CardBody>
    </Card>
  )
}
