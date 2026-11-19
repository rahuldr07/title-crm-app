import type { ReactNode } from 'react'
import './gallery.css'

export function Section({ id, n, title, intro, bare, children }: { id: string; n: string; title: string; intro: string; bare?: boolean; children: ReactNode }) {
  return (
    <section className="gal-el" id={id}>
      <header>
        <span className="tf-eyebrow">{n}</span>
        <h2>{title}</h2>
        <p>{intro}</p>
      </header>
      <div className={bare ? 'gal-stage gal-stage--bg' : 'gal-stage'}>{children}</div>
    </section>
  )
}

export const Row = ({ children }: { children: ReactNode }) => <div className="gal-row">{children}</div>

export function Col({ label, children }: { label?: ReactNode; children: ReactNode }) {
  return (
    <div className="gal-col">
      {label ? <span className="gal-label">{label}</span> : null}
      {children}
    </div>
  )
}

export const Narrow = ({ children }: { children: ReactNode }) => <div className="gal-narrow">{children}</div>
