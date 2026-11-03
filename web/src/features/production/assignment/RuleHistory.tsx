import { List, ListItem } from '@/shared/ui/List'
import { RULE_KIND } from '@/domain/assignment/ruleText'
import type { Rule } from '@/data/types'
import { Note } from '@/shared/ui/Layout'

export function RuleHistory({ rules, fired }: { rules: Rule[]; fired: Record<string, number> }) {
  return (
    <>
      <List>
        {rules.map((r) => (
          <ListItem
            key={r.id}
            icon={<span className={r.on ? 'text-success-strong' : 'tf-muted'}>{r.on ? '✓' : '·'}</span>}
            title={r.n}
            detail={`${r.on ? 'On' : 'Off'} · ${RULE_KIND[r.k][0]} rule${r.lock ? ' · cannot be turned off' : ''}`}
            right={<span className="font-mono tabular-nums tf-muted text-13">{fired[r.id] ?? 0} checks today</span>}
          />
        ))}
      </List>
      <Note top={12}>
        This is the current state and how often each rule was consulted today.{' '}
        <b>A dated change log needs somewhere to store it</b> — nothing here writes to a database
        yet, so edits live only in this session.
      </Note>
    </>
  )
}
