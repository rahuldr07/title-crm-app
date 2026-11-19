import { pickTheme, setAppearance, THEMES, useAppearance, useThemeId, type Appearance } from '@/shared/lib/appearance'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip, Status } from '@/shared/ui/Chip'
import { Radio, Switch } from '@/shared/ui/Controls'
import { Field } from '@/shared/ui/Form'
import { List, ListItem } from '@/shared/ui/List'
import { SettingsSection } from '@/shared/ui/SettingsLayout'

const MODES = [
  ['day', 'When the device is in light mode, use', 'Light themes'],
  ['night', 'When the device is in dark mode, use', 'Dark themes'],
] as const

const SWATCH = ['bg-background', 'bg-card', 'bg-primary'] as const

const TEXT = [
  ['normal', 'Normal', '16 px. Fits the most on a screen.'],
  ['large', 'Large', '18 px. Everything grows together.'],
] as const

const DENSITY = [
  ['comfortable', 'Comfortable', 'Taller rows and more air. Easier late in the shift.'],
  ['compact', 'Compact', 'More rows on a screen. Buttons stay just as easy to hit.'],
] as const

function Themes({ appearance }: { appearance: Appearance }) {
  const inUse = useThemeId()
  const system = appearance.mode === 'system'
  return (
    <>
      <List bare>
        <ListItem
          title="Match system"
          detail={<span id="ap-match-detail">Follow this device’s light and dark setting: one theme in the light, another in the dark.</span>}
          right={
            <Switch
              label="Match system"
              describedBy="ap-match-detail"
              checked={system}
              onChange={(on) => setAppearance({ mode: on ? 'system' : (THEMES.find((t) => t.id === inUse)?.mode ?? 'day') })}
            />
          }
        />
      </List>
      {MODES.map(([mode, slot, plain]) => (
        <Field key={mode} label={system ? slot : plain} as="group" id={`ap-${mode}`} className="mt-4">
          <div className="tf-choices" role="radiogroup" aria-labelledby={`ap-${mode}`}>
            {THEMES.filter((t) => t.mode === mode).map((t) => (
              <Radio
                key={t.id}
                field
                name={system ? `ap-theme-${mode}` : 'ap-theme'}
                card={{
                  title: t.name,
                  detail: (
                    <>
                      {t.why}
                      <span data-theme={t.id} aria-hidden className="mt-1.5 flex gap-1">
                        {SWATCH.map((fill) => (
                          <span key={fill} className={`size-5 rounded-xs border border-control ${fill}`} />
                        ))}
                      </span>
                    </>
                  ),
                }}
                checked={(system ? appearance[mode] : inUse) === t.id}
                onChange={() => setAppearance(pickTheme(appearance, t.id))}
              />
            ))}
          </div>
        </Field>
      ))}
    </>
  )
}

function Choices<T extends string>({
  name,
  label,
  options,
  value,
  onChange,
}: {
  name: string
  label: string
  options: readonly (readonly [T, string, string])[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="tf-choices" role="radiogroup" aria-label={label}>
      {options.map(([k, title, detail]) => (
        <Radio key={k} label={title} name={name} card={{ title, detail }} checked={value === k} onChange={() => onChange(k)} />
      ))}
    </div>
  )
}

export default function AppearanceSection() {
  const appearance = useAppearance()
  return (
    <>
      <SettingsSection title="Theme" sub="Only you see these choices, and they are saved as you make them.">
        <Card padded>
          <Themes appearance={appearance} />
        </Card>
      </SettingsSection>
      <SettingsSection title="Text size">
        <Card padded>
          <Choices name="ap-text" label="Text size" options={TEXT} value={appearance.text} onChange={(text) => setAppearance({ text })} />
        </Card>
      </SettingsSection>
      <SettingsSection title="Density">
        <Card padded>
          <Choices name="ap-density" label="Density" options={DENSITY} value={appearance.density} onChange={(density) => setAppearance({ density })} />
        </Card>
      </SettingsSection>
      <SettingsSection title="Sample" sub="Change a setting above and this sample, the menu and every page follow at once.">
        <Card padded>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Status code="search" />
            <Chip>Draft</Chip>
            <Chip kind="b">Never checked</Chip>
            <Chip kind="v">Paid</Chip>
            <Chip kind="r">Due today</Chip>
            <Chip kind="d">Overdue</Chip>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn>Finish</Btn>
            <Btn variant="outline">Pause</Btn>
          </div>
        </Card>
      </SettingsSection>
    </>
  )
}
