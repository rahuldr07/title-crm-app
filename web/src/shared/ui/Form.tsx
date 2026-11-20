import { createContext, isValidElement, use, useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react'
import { FormProvider, useController, type ControllerRenderProps, type FieldValues, type UseFormReturn } from 'react-hook-form'
import { Banner } from './Banner'
import { FieldContext } from './fieldContext'
import type { FormAlertState } from '@/shared/hooks/useFormAlert'
import { useUnsavedGuard } from '@/shared/hooks/useUnsavedGuard'
import { fmtTime, toIst, TZ2, type TZ } from '@/shared/lib/format'
import { bindingOf, type FieldRole } from './naming'
import { cx, type Space } from './style'
import { Glyph } from './IntentIcon'

const Saved = createContext<{ unsaved: boolean; savedAt: Date | null }>({ unsaved: false, savedAt: null })

const reveal = (form: HTMLFormElement) => () =>
  setTimeout(() => {
    const at = document.activeElement
    if (at && form.contains(at)) at.scrollIntoView({ block: 'center' })
  })

export function Form<I extends FieldValues, O extends FieldValues>({
  form,
  onSubmit,
  children,
  id,
  className,
  style,
  guard = true,
}: {
  form: UseFormReturn<I, unknown, O>
  onSubmit: (values: O) => void
  children: ReactNode
  id?: string
  className?: string
  style?: CSSProperties
  guard?: boolean
}) {
  const { unsaved, savedAt, saving } = useUnsavedGuard(form, guard)
  return (
    <FormProvider {...form}>
      <Saved value={{ unsaved, savedAt }}>
        <form
          noValidate
          id={id}
          className={className}
          style={style}
          onSubmit={(e) => {
            e.preventDefault()
            void form.handleSubmit(saving(onSubmit), reveal(e.currentTarget))(e)
          }}
        >
          {children}
        </form>
      </Saved>
    </FormProvider>
  )
}

export function SaveState({ zone, className }: { zone: typeof TZ | typeof TZ2; className?: string }) {
  const { unsaved, savedAt } = use(Saved)
  const at = savedAt && (zone === TZ2 ? toIst(savedAt) : savedAt)
  const text = unsaved ? 'Unsaved changes' : at ? `Saved · ${fmtTime(at)} ${zone}` : null
  return (
    <div role="status" className={cx(text ? 'tf-savebar' : 'sr-only', className)}>
      {text}
    </div>
  )
}

export function ActionBar({ children, className, role }: { children: ReactNode; className?: string | undefined; role?: 'status' }) {
  return (
    <div role={role} className={cx('tf-savebar', className)}>
      {children}
    </div>
  )
}

export function Fields({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="tf-fields" style={style}>
      {children}
    </div>
  )
}

export function FormAlert({
  alert,
  title,
  ...space
}: { alert: Pick<FormAlertState, 'fault'>; title?: ReactNode } & Space) {
  const box = useRef<HTMLDivElement>(null)
  const n = alert.fault?.n
  useEffect(() => {
    if (n) box.current?.focus()
  }, [n])
  if (!alert.fault) return null
  return (
    <div ref={box} role="alert" tabIndex={-1}>
      <Banner tone="danger" title={title} {...space}>
        {alert.fault.message}
      </Banner>
    </div>
  )
}

type FieldLayout = 'field' | 'bare' | 'wrap'

interface FieldProps {
  label: ReactNode
  hint?: ReactNode
  children: ReactNode
  id?: string
  wide?: boolean
  as?: FieldRole
  layout?: FieldLayout
  optional?: boolean
  className?: string
  style?: CSSProperties
}

export function Field({ name, deps, error, ...props }: FieldProps & { name?: string; deps?: string[] | undefined; error?: string | null | undefined }) {
  return name ? <BoundField name={name} deps={deps} {...props} /> : <FieldBody {...props} message={error ?? undefined} />
}

function BoundField({ name, deps, ...props }: FieldProps & { name: string; deps: string[] | undefined }) {
  const { field, fieldState } = useController({ name, rules: deps ? { deps } : {} })
  return <FieldBody {...props} control={field} message={fieldState.error?.message} />
}

function FieldBody({
  label,
  hint,
  children,
  id: given,
  wide,
  as = 'control',
  layout = 'field',
  optional,
  className,
  style,
  control,
  message,
}: FieldProps & { control?: ControllerRenderProps; message?: string | undefined }) {
  const auto = useId()
  const own = isValidElement<{ id?: unknown }>(children) && typeof children.props.id === 'string' ? children.props.id : undefined
  const id = own ?? given ?? auto
  const hintId = hint && layout === 'field' ? `${id}-hint` : undefined
  const messageId = message && layout !== 'wrap' ? `${id}-error` : undefined
  const binding = { ...bindingOf(as, layout === 'wrap', id, hintId, messageId), control, label: typeof label === 'string' ? label : undefined }
  const tag = as === 'control' && layout !== 'wrap' ? { htmlFor: id, id: `${id}-label` } : as === 'group' ? { id } : {}

  if (layout === 'wrap') {
    return (
      <FieldContext value={binding}>
        <label className={className} style={style}>
          {children}
          {label}
        </label>
      </FieldContext>
    )
  }
  if (layout === 'bare') {
    return (
      <FieldContext value={binding}>
        <label className={className} style={style} {...tag}>
          {label}
        </label>
        {children}
        {messageId ? (
          <div className="tf-error mt-1" id={messageId}>
            {message}
          </div>
        ) : null}
      </FieldContext>
    )
  }
  return (
    <FieldContext value={binding}>
      <div className={cx('tf-field', className)} style={wide ? { gridColumn: '1/-1', ...style } : style}>
        <label className="tf-label" {...tag}>
          {label}
          {optional ? <span className="tf-optional">Optional</span> : null}
        </label>
        {children}
        {hint ? (
          <div className="tf-help" id={hintId}>
            {hint}
          </div>
        ) : null}
        {messageId ? (
          <div className="tf-error" id={messageId}>
            {message}
          </div>
        ) : null}
      </div>
    </FieldContext>
  )
}

export function ReadOnly({ children }: { children: ReactNode }) {
  return (
    <div className="tf-ro">
      <Glyph>
        <path d="M5 7V5.2a3 3 0 0 1 6 0V7M4 7h8v6.5H4z" />
      </Glyph>
      <span>{children}</span>
      <span className="tf-sr-only">, fixed here</span>
    </div>
  )
}

export function FormActions({ children }: { children: ReactNode }) {
  return (
    <div className="tf-form-actions" onMouseDown={(e) => e.preventDefault()}>
      {children}
    </div>
  )
}
