import { useRef, useState } from 'react'
import type { MouseEvent, ReactNode } from 'react'
import type { ContactStatus, Listing, RentalData, TriState } from '../types'
import { CHECK_LABELS, CONTACT_LABELS } from '../types'
import { checkStatus, commuteLabel, p0Mismatches, requirementsByPriority, walkLabel } from '../lib/query'

const TRI_LABELS = { yes: '有', no: '无', undetermined: '待确认' } as const

type Tone = 'good' | 'warn' | 'bad'

function triTone(value: TriState): Tone {
  return value === 'yes' ? 'good' : value === 'no' ? 'bad' : 'warn'
}

function StatusMark({ status }: { status: 'match' | 'mismatch' | 'unknown' }) {
  return (
    <span className={`mark mark-${status}`} aria-hidden="true">
      {status === 'match' ? '✓' : status === 'mismatch' ? '✗' : '?'}
    </span>
  )
}

function CheckRow({ label, status }: { label: string; status: 'match' | 'mismatch' | 'unknown' }) {
  return (
    <li className={`check check-${status}`}>
      <StatusMark status={status} />
      <span className="check-label">{label}</span>
      <span className="check-status">{CHECK_LABELS[status]}</span>
    </li>
  )
}

function Feature({ tone, children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`feature ${tone ? `tone-${tone}` : ''}`}>
      {tone && <i className="feature-dot" aria-hidden="true" />}
      {children}
    </span>
  )
}

interface ListingCardProps {
  listing: Listing
  data: RentalData
  readOnly?: boolean
  onEdit: (listing: Listing) => void
  onDelete: (listing: Listing) => void
  onStatusChange: (listing: Listing, status: ContactStatus) => void
}

export function ListingCard({
  listing,
  data,
  readOnly = false,
  onEdit,
  onDelete,
  onStatusChange,
}: ListingCardProps) {
  const groups = requirementsByPriority(data)
  const p0 = groups.get('P0') ?? []
  const rest = [...(groups.get('P1') ?? []), ...(groups.get('P2') ?? []), ...(groups.get('P3') ?? [])]
  const blockers = p0Mismatches(listing, data)
  const p0Match = p0.filter((req) => checkStatus(listing, req.id) === 'match').length
  const p0Unknown = p0.filter((req) => checkStatus(listing, req.id) === 'unknown').length
  const verdict =
    blockers.length > 0
      ? { label: `${blockers.length} 项 P0 不符合`, tone: 'bad' as const }
      : p0Unknown > 0
        ? { label: `${p0Unknown} 项 P0 待确认`, tone: 'warn' as const }
        : { label: 'P0 全通过', tone: 'good' as const }
  const location = listing.location
  const elevator = listing.hasElevator === true ? '有电梯' : listing.hasElevator === false ? '无电梯' : '电梯待确认'
  const elevatorTone: Tone =
    listing.hasElevator === true ? 'good' : listing.hasElevator === false ? 'bad' : 'warn'

  const p0DetailsRef = useRef<HTMLDetailsElement>(null)
  const [p0Open, setP0Open] = useState(false)
  const [restOpen, setRestOpen] = useState(false)

  // 整卡点击只是鼠标用户的快捷方式；键盘用户仍通过 summary 操作
  const handleCardClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement
    if (
      target.closest(
        'a, button, input, select, textarea, summary, label, .more-checks, .blockers, .note, .listing-foot',
      )
    ) {
      return
    }
    if (window.getSelection()?.toString()) return
    const details = p0DetailsRef.current
    if (details) details.open = !details.open
  }

  return (
    <article className={`listing-card status-${listing.contactStatus}`} onClick={handleCardClick}>
      <header className="listing-head">
        <div className="listing-id">
          <div className="listing-tags">
            <span className={`verdict verdict-${verdict.tone}`}>{verdict.label}</span>
            <span className={`contact-chip contact-${listing.contactStatus}`}>
              {CONTACT_LABELS[listing.contactStatus]}
            </span>
            <span className="area-chip">
              {listing.district} · {listing.area || '区域待确认'}
            </span>
          </div>
          <h3>{listing.community || listing.title}</h3>
          <p className="listing-sub">
            {listing.layout} · {listing.sizeSqm ? `${listing.sizeSqm}㎡` : '面积待确认'} · {listing.floor}
            {listing.totalFloors ? ` / 共 ${listing.totalFloors} 层` : ''} · {listing.facing || '朝向待确认'}
          </p>
        </div>
        <div className="rent">
          <span className="rent-number">{listing.rent.toLocaleString('zh-CN')}</span>
          <span className="rent-unit">元/月</span>
        </div>
      </header>

      <div className="feature-row">
        <Feature tone={triTone(listing.gas)}>燃气 {TRI_LABELS[listing.gas]}</Feature>
        <Feature tone={triTone(listing.toilet)}>蹲厕 {TRI_LABELS[listing.toilet]}</Feature>
        <Feature tone={triTone(listing.balcony)}>阳台 {TRI_LABELS[listing.balcony]}</Feature>
        <Feature tone={elevatorTone}>{elevator}</Feature>
        {listing.source.url ? (
          <a className="feature feature-link" href={listing.source.url} target="_blank" rel="noopener noreferrer">
            查看{listing.source.platform || '原房源'} ↗
          </a>
        ) : (
          <Feature>{listing.source.platform || '来源未记录'}</Feature>
        )}
      </div>

      <section className="commute" aria-label="到福保的通勤">
        <div className="commute-rail">
          <span className="stop">
            <i className="dot origin" aria-hidden="true" />
            <span>
              {location.nearestStation || '最近站待确认'}
              {location.metroLines.length > 0 && (
                <em>{location.metroLines.join(' / ')}</em>
              )}
            </span>
          </span>
          <span className="rail" aria-hidden="true">
            <span className="rail-caption">
              {location.stationsToFubao ? `${location.stationsToFubao} 站` : '站数待确认'}
              {location.transfer ? ` · ${location.transfer}` : ''}
            </span>
          </span>
          <span className="stop terminus">
            <i className="dot" aria-hidden="true" />
            <span>福保</span>
          </span>
        </div>
        <div className="commute-meta">
          <strong className={location.commuteVerified ? 'verified' : ''}>{commuteLabel(listing)}</strong>
          <span>{walkLabel(listing)}</span>
        </div>
      </section>

      <section className="checks">
        <div className="checks-head">
          <h4>P0 硬性条件</h4>
          <div className="tallies">
            <span className="tally tally-good">✓ {p0Match}</span>
            {p0Unknown > 0 && <span className="tally tally-warn">? {p0Unknown}</span>}
            {blockers.length > 0 && <span className="tally tally-bad">✗ {blockers.length}</span>}
          </div>
        </div>
        {blockers.length > 0 && (
          <ul className="blockers">
            {blockers.map((req) => (
              <li className="blocker" key={req.id}>
                <span aria-hidden="true">✗</span>
                {req.name}
              </li>
            ))}
          </ul>
        )}
        <details
          ref={p0DetailsRef}
          className="more-checks"
          onToggle={(event) => setP0Open(event.currentTarget.open)}
        >
          <summary>{p0Open ? '收起 P0 明细' : `查看 P0 明细（${p0.length} 项）`}</summary>
          <ul className="check-grid">
            {p0.map((req) => (
              <CheckRow key={req.id} label={req.name} status={checkStatus(listing, req.id)} />
            ))}
          </ul>
        </details>
        <details
          className="more-checks"
          onToggle={(event) => setRestOpen(event.currentTarget.open)}
        >
          <summary>{restOpen ? '收起其余条件' : `P1–P3 其余条件（${rest.length} 项）`}</summary>
          <ul className="check-grid">
            {rest.map((req) => (
              <CheckRow key={req.id} label={`${req.priority} ${req.name}`} status={checkStatus(listing, req.id)} />
            ))}
          </ul>
        </details>
      </section>

      {listing.note && <p className="note">{listing.note}</p>}

      <footer className="listing-foot">
        <label className="status-select">
          <span>联系状态</span>
          <select
            value={listing.contactStatus}
            disabled={readOnly}
            onChange={(event) => onStatusChange(listing, event.target.value as ContactStatus)}
          >
            {(Object.keys(CONTACT_LABELS) as ContactStatus[]).map((status) => (
              <option key={status} value={status}>
                {CONTACT_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        {!readOnly && (
          <div className="card-actions">
            <button type="button" className="text-button" onClick={() => onEdit(listing)}>
              编辑
            </button>
            <button type="button" className="text-button danger-text" onClick={() => onDelete(listing)}>
              删除
            </button>
          </div>
        )}
      </footer>
    </article>
  )
}
