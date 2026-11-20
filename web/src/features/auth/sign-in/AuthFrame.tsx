import type { ReactNode } from 'react'
import { COMPANY_NAME, LOGO_URL } from '@/data/brand'
import { ASSIGN_STAGES } from '@/data/org'
import { useNaming } from '@/domain/company/naming'

function ParcelMap() {
  return (
    <svg className="si-map" viewBox="0 0 880 900" preserveAspectRatio="xMidYMid slice" fill="none" stroke="currentColor" aria-hidden="true" focusable="false">
      <path strokeWidth="1" d="M0 120 L880 80 M0 280 L880 250 M0 450 L880 440 M0 620 L880 610 M0 790 L880 780 M120 0 L150 900 M300 0 L310 900 M470 0 L470 900 M630 0 L610 900 M790 0 L760 900" />
      <path strokeWidth="1.5" d="M150 120 L300 110 L305 280 L160 290 Z M470 250 L630 245 L615 440 L470 445 Z M610 610 L760 605 L770 780 L615 785 Z M310 450 L470 445 L470 620 L312 625 Z" />
      <path strokeWidth="5" d="M0 540 Q200 480 320 560 T600 690 T880 660" />
      <circle cx="390" cy="530" r="5" fill="currentColor" stroke="none" />
    </svg>
  )
}

function Facts() {
  const stages = useNaming().filter((row) => (row.stage !== null && ASSIGN_STAGES.includes(row.stage)) || row.status === 'sent')
  return (
    <ul className="si-facts">
      <li>
        <b>IST · ET</b>
        <span>both clocks on every due date</span>
      </li>
      {stages.length ? (
        <li>
          <b>{stages.length} stages</b>
          <span>{stages.map((row) => row.name).join(' → ')}</span>
        </li>
      ) : null}
    </ul>
  )
}

export function AuthFrame({ children, foot }: { children: ReactNode; foot: string }) {
  return (
    <div className="si">
      <aside className="si-brand">
        <ParcelMap />
        <span className="si-tile-logo">
          <img src={LOGO_URL} alt={COMPANY_NAME} width={161} height={70} />
        </span>
        <div className="si-pitch">
          <p className="si-headline">Every order, from Search to Sent.</p>
          <p>The {COMPANY_NAME} workspace: orders, people, time and billing in one place.</p>
        </div>
        <Facts />
      </aside>
      <section className="si-pane">
        <div className="si-card">{children}</div>
        <p className="si-pane-foot">{foot}</p>
      </section>
    </div>
  )
}
