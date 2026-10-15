import { setClock } from '@/shared/lib/clock'
import { NOW, summary } from './goldens/lib'
import { exportClients } from './goldens/clients'
import { exportSla } from './goldens/sla'
import { exportPayroll } from './goldens/payroll'
import { exportPeople } from './goldens/people'
import { exportOrders } from './goldens/orders'
import { exportLeave } from './goldens/leave'
import { exportAssignment } from './goldens/assignment'

if (process.env.TZ !== 'UTC') throw new Error('run with TZ=UTC so the prototype reads dates in UTC')

setClock(() => new Date(NOW))

exportSla()
exportClients()
exportPayroll()
exportPeople()
exportOrders()
exportLeave()
exportAssignment()

console.log(`${summary().length} golden files`)
