import { COMPANY_NAME } from '@/data/brand'
import { BoltIcon, ReportIcon, SearchIcon, ShieldIcon, Street } from './SignInArt'
import { Mark } from './Mark'

const FEATURES = [
  [SearchIcon, 'Title Searches', 'Accurate and reliable results'],
  [ReportIcon, 'Property Reports', 'Detailed, comprehensive, on time'],
  [BoltIcon, 'Electronic Ordering', 'Fast, secure, and easy'],
  [ShieldIcon, 'Quality Control', 'Built on accuracy and trust'],
] as const

export function Hero() {
  return (
    <section className="si-hero" aria-label={`${COMPANY_NAME} at a glance`}>
      <div className="si-glow" aria-hidden="true" />
      <div className="si-hero-in">
        <Mark height={110} crop={260} />
        <p className="si-kicker">Title production, end to end</p>
        <h1 className="si-title">
          Trusted Title Solutions
          <br />
          <span className="si-title-accent">for a Smoother Tomorrow</span>
        </h1>
        <p className="si-lede">
          {COMPANY_NAME} provides comprehensive title search and property report services to help you move
          transactions forward with confidence.
        </p>
        <ul className="si-feats">
          {FEATURES.map(([Glyph, title, detail]) => (
            <li key={title}>
              <span className="si-tile">
                <Glyph />
              </span>
              <span>
                <b>{title}</b>
                <span>{detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="si-scene">
        <Street />
        <div className="si-slant" aria-hidden="true" />
        <div className="si-float" aria-hidden="true">
          <span className="si-float-dot" />
          <span>
            <b>On time, every order</b>
            <span>Every clock runs in ET for clients and IST for staff</span>
          </span>
        </div>
      </div>
    </section>
  )
}
