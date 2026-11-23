import { useState } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { SHORTCUTS, setSingleKeys, singleKeysOn } from '@/shared/lib/shortcuts'
import { Switch } from '@/shared/ui/Controls'
import { Field } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'

export default function ShortcutHelp() {
  const { me } = useSession()
  const [on, setOn] = useState(() => singleKeysOn(me.id))
  return (
    <>
      <Field layout="wrap" label="Single-key shortcuts" className="flex items-center gap-2.5 font-semibold">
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
          ? 'c, j, k, n, f, r, x, [, ] and ? act only while you are not typing in a field. Turn them off if they get in the way of a screen reader or speech input.'
          : 'Off for you on this browser: c, j, k, n, f, r, x, [, ] and ? do nothing. Enter and Ctrl K still work, and this list stays in Search and in your account menu.'}
      </Note>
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
            <tr key={`${s.key} ${s.where}`}>
              <td>
                <kbd className="tf-kbd whitespace-nowrap">
                  {s.key}
                </kbd>
              </td>
              <td>{s.action}</td>
              <td>{s.where}</td>
            </tr>
          ))}
        </tbody>
      </MatrixTable>
    </>
  )
}
