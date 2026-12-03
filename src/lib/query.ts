import type {
  CheckStatus,
  Listing,
  ListingCheck,
  Priority,
  RentalData,
  Requirement,
} from '../types'

export function checkStatus(listing: Listing, requirementId: string): CheckStatus {
  return listing.checks.find((c) => c.requirementId === requirementId)?.status ?? 'unknown'
}

export function requirementsByPriority(data: RentalData): Map<Priority, Requirement[]> {
  const groups = new Map<Priority, Requirement[]>([
    ['P0', []],
    ['P1', []],
    ['P2', []],
    ['P3', []],
  ])
  for (const req of data.requirements) groups.get(req.priority)?.push(req)
  return groups
}

export function p0Mismatches(listing: Listing, data: RentalData): Requirement[] {
  return data.requirements.filter(
    (req) => req.priority === 'P0' && checkStatus(listing, req.id) === 'mismatch',
  )
}

export function p0Unknowns(listing: Listing, data: RentalData): Requirement[] {
  return data.requirements.filter(
    (req) => req.priority === 'P0' && checkStatus(listing, req.id) === 'unknown',
  )
}

export function unknownCount(listing: Listing, data: RentalData): number {
  return data.requirements.filter(
    (req) => req.priority !== 'P3' && checkStatus(listing, req.id) === 'unknown',
  ).length
}

export type SortKey = 'recommended' | 'rent' | 'size' | 'commute'

export function sortListings(listings: Listing[], data: RentalData, key: SortKey): Listing[] {
  const copy = [...listings]
  copy.sort((a, b) => {
    if (key === 'rent') return a.rent - b.rent
    if (key === 'size') return (b.sizeSqm ?? 0) - (a.sizeSqm ?? 0)
    if (key === 'commute')
      return (a.location.commuteEstimateMinutes ?? 999) - (b.location.commuteEstimateMinutes ?? 999)
    const mismatch = p0Mismatches(a, data).length - p0Mismatches(b, data).length
    if (mismatch !== 0) return mismatch
    const commute =
      (a.location.commuteEstimateMinutes ?? 999) - (b.location.commuteEstimateMinutes ?? 999)
    if (commute !== 0) return commute
    return a.rent - b.rent
  })
  return copy
}

export function commuteLabel(listing: Listing): string {
  const minutes = listing.location.commuteEstimateMinutes
  if (minutes === null) return '未测算'
  return listing.location.commuteVerified ? `${minutes} 分钟（实测）` : `约 ${minutes} 分钟（估算）`
}

export function walkLabel(listing: Listing): string {
  const meters = listing.location.walkToStationMeters
  if (meters === null) return '步行距离待测'
  return `步行 ${meters} 米`
}

export function nowIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

export function newId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 8)
  return `${prefix}-${Date.now().toString(36)}-${random}`
}

export function upsertListing(listings: Listing[], listing: Listing): Listing[] {
  const index = listings.findIndex((item) => item.id === listing.id)
  if (index === -1) return [...listings, listing]
  return listings.map((item) => (item.id === listing.id ? listing : item))
}

export function removeRequirement(data: RentalData, requirementId: string): RentalData {
  return {
    ...data,
    requirements: data.requirements.filter((req) => req.id !== requirementId),
    listings: data.listings.map((listing) => ({
      ...listing,
      checks: listing.checks.filter((check: ListingCheck) => check.requirementId !== requirementId),
    })),
  }
}

export function emptyListing(data: RentalData): Listing {
  return {
    id: newId('listing'),
    title: '',
    community: '',
    district: '龙岗区',
    area: '',
    rent: 0,
    layout: '2室1厅1卫',
    sizeSqm: null,
    floor: '',
    totalFloors: null,
    hasElevator: null,
    facing: '',
    gas: 'undetermined',
    toilet: 'undetermined',
    balcony: 'undetermined',
    location: {
      address: '',
      nearestStation: '',
      metroLines: [],
      walkToStationMeters: null,
      transfer: '',
      stationsToFubao: null,
      commuteEstimateMinutes: null,
      commuteVerified: false,
    },
    source: { platform: '房天下', url: '' },
    checks: data.requirements.map((req) => ({ requirementId: req.id, status: 'unknown' as CheckStatus })),
    contactStatus: 'uncontacted',
    note: '',
    createdAt: nowIsoDate(),
    updatedAt: nowIsoDate(),
  }
}
