import { useSession } from '@/domain/auth/SessionProvider'
import { ASKS, ASK_WORDS, setAsk, useAsks } from '@/domain/company/asks'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Switch } from '@/shared/ui/Controls'
import { Fault } from '@/shared/ui/Fault'
import { Field } from '@/shared/ui/Form'
import { RequireCap } from '@/shared/ui/RequireCap'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { useUi } from '@/shared/ui/UiProvider'

function Requests() {
  const { me } = useSession()
  const { toast } = useUi()
  const asks = useAsks()
  const [fault, refuse] = useRefusal()
  return (
    <SettingsSection title="Requests staff can send" sub="A request that is off stays on the person’s screen with the reason, and nobody can send it. Requests already sent are not touched.">
      <Fault text={fault} />
      <div className="grid gap-2 @min-[44rem]:grid-cols-2">
        {ASKS.map((kind) => (
          <Field
            key={kind}
            layout="wrap"
            className="flex items-center gap-3 rounded-ctl border border-border px-3.5 py-3 text-sm"
            label={
              <span>
                <b>{ASK_WORDS[kind].label}</b>
                <span className="block text-13">{asks[kind] ? ASK_WORDS[kind].hint : <span className="text-warning-text">Off: nobody can send these.</span>}</span>
              </span>
            }
          >
            <Switch
              field
              checked={asks[kind]}
              onChange={(on) => {
                if (refuse(setAsk(me, kind, on))) toast({ title: `${ASK_WORDS[kind].label} turned ${on ? 'on' : 'off'}`, rec: 'What staff can ask for' })
              }}
            />
          </Field>
        ))}
      </div>
    </SettingsSection>
  )
}

export default function RequestsSection() {
  return (
    <RequireCap cap="people" words="change what staff can ask for">
      <div className="@container">
        <Requests />
      </div>
    </RequireCap>
  )
}
