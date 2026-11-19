import { useEffect, useRef, type ReactNode } from 'react'
import { Card } from './Card'

function Actions({ children }: { children: ReactNode }) {
  const pressed = useRef(Infinity)
  useEffect(() => {
    pressed.current = performance.now()
  }, [])
  return (
    <div
      className="tf-nowcard__acts"
      onClickCapture={(e) => {
        if (!(e.target as Element).closest('button, a')) return
        if (e.timeStamp - pressed.current < 700) {
          e.preventDefault()
          e.stopPropagation()
        } else pressed.current = e.timeStamp
      }}
    >
      {children}
    </div>
  )
}

export function WorkingCard({
  label,
  stage,
  state,
  children,
  due,
  actions,
}: {
  label: string
  stage?: ReactNode
  state?: ReactNode
  children: ReactNode
  due?: { label: string; value: ReactNode; lines?: readonly ReactNode[] }
  actions?: ReactNode
}) {
  return (
    <Card padded className="tf-nowcard">
      <div>
        <div className="tf-nowcard__top">
          <span className="tf-nowcard__label">{label}</span>
          {stage}
          {state}
        </div>
        {children}
      </div>
      {due ? (
        <div className="tf-nowcard__due">
          <span className="tf-nowcard__label">{due.label}</span>
          <b>{due.value}</b>
          {due.lines?.map((line, i) => (
            <span key={i}>{line}</span>
          ))}
        </div>
      ) : null}
      {actions ? <Actions>{actions}</Actions> : null}
    </Card>
  )
}
