import { useState } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { SHORTCUTS, setSingleKeys, singleKeysOn } from '@/shared/lib/shortcuts'
import { Switch } from '@/shared/ui/Controls'
import { Field } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'

export function ShortcutHelp() {
  const { me } = useSession()
  const [on, setOn] = useState(() => singleKeysOn(me.id))
  return (
    <>
      <MatrixTable label="Keyboard shortcuts">
        <thead>
          <tr>
            <Th>Key</Th>
            <Th>What it does</Th>
            <Th>Where</Th>
          </tr>
        </thead>
        <tbody>
          {SHORTCUTS.map((s) => (
            <tr key={s.key}>
              <td>
                <kbd className="rounded-[5px] border border-hair px-[5px] font-mono text-label font-medium whitespace-nowrap">
                  {s.key}
                </kbd>
              </td>
              <td>{s.action}</td>
              <td>{s.where}</td>
            </tr>
          ))}
        </tbody>
      </MatrixTable>
      <Field layout="wrap" label="Single-key shortcuts" className="mt-4 flex items-center gap-2.5 font-semibold">
        <Switch
          field
          checked={on}
          onChange={(v) => {
            setSingleKeys(me.id, v)
            setOn(v)
          }}
        />
      </Field>
      <Note top={6}>
        {on
          ? 'j, k, n, f, r and ? act only while you are not typing in a field. Turn them off if they get in the way of a screen reader or speech input.'
          : 'Off for you on this browser: j, k, n, f, r and ? do nothing. Enter and Ctrl K still work, and this list stays in Search under Keyboard shortcuts.'}
      </Note>
    </>
  )
}
