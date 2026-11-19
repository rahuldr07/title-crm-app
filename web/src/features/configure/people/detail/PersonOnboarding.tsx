import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Meter } from '@/shared/ui/Bar'
import type { Person } from '@/data/types'
import { recordGaps } from './personDetail'

export function PersonRecord({ person }: { person: Person }) {
  const { have, of, missing, invalid } = recordGaps(person)
  return (
    <Card>
      <CardHead title="Record" />
      <CardBody>
        <Meter value={have} max={of} tone={missing.length || invalid.length ? 'warn' : 'ok'} />
        <p className="mt-3 text-13">
          {missing.length || invalid.length ? (
            <>
              {have} of {of} details are in.
              {missing.length ? (
                <>
                  {' '}Missing: <b>{missing.join(', ')}</b>.
                </>
              ) : null}
              {invalid.length ? (
                <>
                  {' '}Not valid: <b>{invalid.join(', ')}</b>.
                </>
              ) : null}
            </>
          ) : (
            `All ${of} details are in.`
          )}
        </p>
      </CardBody>
    </Card>
  )
}
