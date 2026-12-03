import { useMemo, useState } from 'react'
import type { ContactStatus, Listing } from '../types'
import { CONTACT_LABELS } from '../types'
import {
  emptyListing,
  p0Mismatches,
  sortListings,
  unknownCount,
  type SortKey,
} from '../lib/query'
import { useStore } from '../state/store'
import { ListingCard } from '../components/ListingCard'
import { ListingForm } from '../components/ListingForm'
import { ConfirmDialog } from '../components/ConfirmDialog'

type ElevatorFilter = 'all' | 'yes' | 'no' | 'unknown'
type StatusFilter = 'all' | ContactStatus

const SORT_LABELS: Record<SortKey, string> = {
  recommended: '推荐顺序',
  rent: '租金从低到高',
  size: '面积从大到小',
  commute: '通勤从短到长',
}

export function ListingsPage() {
  const { demo, lock, update } = useStore()
  const data = lock.data ?? demo
  const readOnly = lock.data === null
  const [areaFilter, setAreaFilter] = useState('all')
  const [elevatorFilter, setElevatorFilter] = useState<ElevatorFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [onlyCommuteOk, setOnlyCommuteOk] = useState(false)
  const [onlyNoP0Mismatch, setOnlyNoP0Mismatch] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>('recommended')
  const [editing, setEditing] = useState<Listing | null>(null)
  const [deleting, setDeleting] = useState<Listing | null>(null)

  const meta = data?.meta
  const areas = useMemo(
    () => Array.from(new Set((data?.listings ?? []).map((item) => item.area).filter(Boolean))).sort(),
    [data],
  )

  const visible = useMemo(() => {
    if (!data) return []
    const limit = data.meta.commuteLimitMinutes
    const filtered = data.listings.filter((listing) => {
      if (areaFilter !== 'all' && listing.area !== areaFilter) return false
      if (elevatorFilter !== 'all') {
        const actual =
          listing.hasElevator === null ? 'unknown' : listing.hasElevator ? 'yes' : 'no'
        if (actual !== elevatorFilter) return false
      }
      if (statusFilter !== 'all' && listing.contactStatus !== statusFilter) return false
      if (onlyCommuteOk) {
        const minutes = listing.location.commuteEstimateMinutes
        if (minutes === null || minutes > limit) return false
      }
      if (onlyNoP0Mismatch && p0Mismatches(listing, data).length > 0) return false
      return true
    })
    return sortListings(filtered, data, sortKey)
  }, [data, areaFilter, elevatorFilter, statusFilter, onlyCommuteOk, onlyNoP0Mismatch, sortKey])

  if (!data || !meta) return null

  const commuteOk = data.listings.filter((listing) => {
    const minutes = listing.location.commuteEstimateMinutes
    return minutes !== null && minutes <= meta.commuteLimitMinutes
  }).length
  const cleanP0 = data.listings.filter((listing) => p0Mismatches(listing, data).length === 0).length
  const unknownTotal = data.listings.reduce((sum, listing) => sum + unknownCount(listing, data), 0)

  const saveListing = (listing: Listing) => {
    update((current) => {
      const exists = current.listings.some((item) => item.id === listing.id)
      return {
        ...current,
        listings: exists
          ? current.listings.map((item) => (item.id === listing.id ? listing : item))
          : [...current.listings, listing],
      }
    })
    setEditing(null)
  }

  const changeStatus = (listing: Listing, status: ContactStatus) => {
    update((current) => ({
      ...current,
      listings: current.listings.map((item) =>
        item.id === listing.id
          ? { ...item, contactStatus: status, updatedAt: new Date().toISOString().slice(0, 10) }
          : item,
      ),
    }))
  }

  const deleteListing = (listing: Listing) => {
    update((current) => ({
      ...current,
      listings: current.listings.filter((item) => item.id !== listing.id),
    }))
    setDeleting(null)
  }

  return (
    <div className="page listings-page">
      <section className="stats" aria-label="概览">
        <div className="stat">
          <span className="stat-number">{data.listings.length}</span>
          <span className="stat-label">候选房源</span>
        </div>
        <div className="stat">
          <span className="stat-number">{cleanP0}</span>
          <span className="stat-label">P0 无不符合</span>
        </div>
        <div className="stat">
          <span className="stat-number">{commuteOk}</span>
          <span className="stat-label">通勤 ≤{meta.commuteLimitMinutes} 分钟</span>
        </div>
        <div className="stat">
          <span className="stat-number">{unknownTotal}</span>
          <span className="stat-label">P0–P2 待电话确认</span>
        </div>
      </section>

      <section className="filters" aria-label="筛选">
        <label className="filter">
          <span>片区</span>
          <select value={areaFilter} onChange={(event) => setAreaFilter(event.target.value)}>
            <option value="all">全部</option>
            {areas.map((area) => (
              <option key={area} value={area}>
                {area}
              </option>
            ))}
          </select>
        </label>
        <label className="filter">
          <span>电梯</span>
          <select
            value={elevatorFilter}
            onChange={(event) => setElevatorFilter(event.target.value as ElevatorFilter)}
          >
            <option value="all">全部</option>
            <option value="yes">有电梯</option>
            <option value="no">无电梯</option>
            <option value="unknown">待确认</option>
          </select>
        </label>
        <label className="filter">
          <span>联系状态</span>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
          >
            <option value="all">全部</option>
            {(Object.keys(CONTACT_LABELS) as ContactStatus[]).map((status) => (
              <option key={status} value={status}>
                {CONTACT_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <label className="filter">
          <span>排序</span>
          <select value={sortKey} onChange={(event) => setSortKey(event.target.value as SortKey)}>
            {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
              <option key={key} value={key}>
                {SORT_LABELS[key]}
              </option>
            ))}
          </select>
        </label>
        <label className="filter toggle">
          <input
            type="checkbox"
            checked={onlyCommuteOk}
            onChange={(event) => setOnlyCommuteOk(event.target.checked)}
          />
          <span>只看通勤达标</span>
        </label>
        <label className="filter toggle">
          <input
            type="checkbox"
            checked={onlyNoP0Mismatch}
            onChange={(event) => setOnlyNoP0Mismatch(event.target.checked)}
          />
          <span>只看 P0 无不符合</span>
        </label>
        <div className="filter-result">
          {visible.length} / {data.listings.length} 套
        </div>
        <button
          type="button"
          className="button primary compact-button"
          disabled={readOnly}
          title={readOnly ? '解锁后才能新增房源' : undefined}
          onClick={() => setEditing(emptyListing(data))}
        >
          新增房源
        </button>
      </section>

      {visible.length === 0 ? (
        <p className="empty">没有符合当前筛选的房源。放宽一个条件，或新增一套。</p>
      ) : (
        <div className="listing-grid">
          {visible.map((listing) => (
            <ListingCard
              key={listing.id}
              listing={listing}
              data={data}
              readOnly={readOnly}
              onEdit={setEditing}
              onDelete={setDeleting}
              onStatusChange={changeStatus}
            />
          ))}
        </div>
      )}

      {editing && (
        <ListingForm
          listing={editing}
          data={data}
          onSave={saveListing}
          onCancel={() => setEditing(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="删除房源"
          message={`确认删除「${deleting.community || deleting.title}」？删除后需要重新录入。`}
          onConfirm={() => deleteListing(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  )
}
