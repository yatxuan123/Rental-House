import type { ContactStatus, Listing, RentalData } from '../types'
import { CHECK_LABELS, CONTACT_LABELS } from '../types'
import { checkStatus, commuteLabel, p0Mismatches, requirementsByPriority, walkLabel } from '../lib/query'

const TRI_LABELS = { yes: '有', no: '无', undetermined: '待确认' } as const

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
  const location = listing.location

  return (
    <article className={`listing-card status-${listing.contactStatus}`}>
      <header className="listing-head">
        <div>
          <h3>
            {listing.community || listing.title}
            <span className="area-chip">
              {listing.district} · {listing.area || '区域待确认'}
            </span>
          </h3>
          <p className="listing-sub">
            {listing.layout} · {listing.sizeSqm ? `${listing.sizeSqm}㎡` : '面积待确认'} ·{' '}
            {listing.floor}
            {listing.totalFloors ? ` / 共 ${listing.totalFloors} 层` : ''} ·{' '}
            {listing.hasElevator === true ? '有电梯' : listing.hasElevator === false ? '无电梯' : '电梯待确认'} ·{' '}
            {listing.facing || '朝向待确认'}
          </p>
        </div>
        <div className="rent">
          <span className="rent-number">{listing.rent.toLocaleString('zh-CN')}</span>
          <span className="rent-unit">元/月</span>
        </div>
      </header>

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

      <dl className="facts">
        <div>
          <dt>燃气</dt>
          <dd>{TRI_LABELS[listing.gas]}</dd>
        </div>
        <div>
          <dt>蹲厕</dt>
          <dd>{TRI_LABELS[listing.toilet]}</dd>
        </div>
        <div>
          <dt>阳台</dt>
          <dd>{TRI_LABELS[listing.balcony]}</dd>
        </div>
        <div>
          <dt>来源</dt>
          <dd>
            {listing.source.url ? (
              <a href={listing.source.url} target="_blank" rel="noopener noreferrer">
                查看{listing.source.platform || '原房源'}
              </a>
            ) : (
              listing.source.platform || '未记录'
            )}
          </dd>
        </div>
      </dl>

      <section className="checks">
        <h4>
          P0 硬性条件
          <span className={blockers.length > 0 ? 'badge bad' : 'badge good'}>
            {blockers.length > 0 ? `${blockers.length} 项不符合` : '无不符合'}
          </span>
        </h4>
        <ul className="check-grid">
          {p0.map((req) => (
            <CheckRow key={req.id} label={req.name} status={checkStatus(listing, req.id)} />
          ))}
        </ul>
        <details className="more-checks">
          <summary>P1–P3 其余条件</summary>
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
