import { isValidElement, useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react'
import { FormProvider, useController, type ControllerRenderProps, type FieldValues, type UseFormReturn } from 'react-hook-form'
import { Banner } from './Banner'
import { FieldContext } from './fieldContext'
import type { FormAlertState } from '@/shared/hooks/useFormAlert'
import { bindingOf, type FieldRole } from './naming'
import { cx, type Space } from './style'

type Submits<I extends FieldValues, O extends FieldValues> =
  | { form?: undefined; onSubmit: () => void }
  | { form: UseFormReturn<I, unknown, O>; onSubmit: (values: O) => void }

const reveal = (form: HTMLFormElement) => () =>
  setTimeout(() => {
    const at = document.activeElement
    if (at && form.contains(at)) at.scrollIntoView({ block: 'center' })
  })

export function Form<I extends FieldValues, O extends FieldValues>(
  props: { children: ReactNode; id?: string; className?: string; style?: CSSProperties } & Submits<I, O>,
) {
  const form = (
    <form
      noValidate
      id={props.id}
      className={props.className}
      style={props.style}
      onSubmit={(e) => {
        e.preventDefault()
        if (props.form) void props.form.handleSubmit(props.onSubmit, reveal(e.currentTarget))(e)
        else props.onSubmit()
      }}
    >
      {props.children}
    </form>
  )
  return props.form ? <FormProvider {...props.form}>{form}</FormProvider> : form
}

export function Fields({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="frm" style={style}>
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
      <Banner kind="d" icon="⚑" title={title} {...space}>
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
  className?: string
  style?: CSSProperties
}

export function Field({ name, deps, ...props }: FieldProps & { name?: string; deps?: string[] | undefined }) {
  return name ? <BoundField name={name} deps={deps} {...props} /> : <FieldBody {...props} />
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
  const binding = { ...bindingOf(as, layout === 'wrap', id, hintId, messageId), control }
  const tag = as === 'control' && layout !== 'wrap' ? { htmlFor: id } : as === 'group' ? { id } : {}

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
          <div className="mt-[5px] text-label text-bad" id={messageId}>
            {message}
          </div>
        ) : null}
      </FieldContext>
    )
  }
  return (
    <FieldContext value={binding}>
      <div className={cx('fld', className)} style={wide ? { gridColumn: '1/-1', ...style } : style}>
        <label {...tag}>{label}</label>
        {children}
        {hint ? (
          <div className="hint" id={hintId}>
            {hint}
          </div>
        ) : null}
        {messageId ? (
          <div className="hint text-bad" id={messageId}>
            {message}
          </div>
        ) : null}
      </div>
    </FieldContext>
  )
}

export function ReadOnly({ children }: { children: ReactNode }) {
  return <div className="ro">{children}</div>
}

export function FormActions({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: 'flex', gap: 9, justifyContent: 'flex-end', marginTop: 18 }} onMouseDown={(e) => e.preventDefault()}>
      {children}
    </div>
  )
}
