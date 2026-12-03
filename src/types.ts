export type Priority = 'P0' | 'P1' | 'P2' | 'P3'
export type CheckStatus = 'match' | 'mismatch' | 'unknown'
export type TriState = 'yes' | 'no' | 'undetermined'
export type ContactStatus =
  | 'uncontacted'
  | 'contacted'
  | 'toiletConfirmed'
  | 'viewingScheduled'
  | 'rejected'

export interface Requirement {
  id: string
  priority: Priority
  name: string
  standard: string
  verify: string
  note: string
}

export interface ListingCheck {
  requirementId: string
  status: CheckStatus
}

export interface ListingLocation {
  address: string
  nearestStation: string
  metroLines: string[]
  walkToStationMeters: number | null
  transfer: string
  stationsToFubao: number | null
  commuteEstimateMinutes: number | null
  commuteVerified: boolean
}

export interface ListingSource {
  platform: string
  url: string
}

export interface Listing {
  id: string
  title: string
  community: string
  district: string
  area: string
  rent: number
  layout: string
  sizeSqm: number | null
  floor: string
  totalFloors: number | null
  hasElevator: boolean | null
  facing: string
  gas: TriState
  toilet: TriState
  balcony: TriState
  location: ListingLocation
  source: ListingSource
  checks: ListingCheck[]
  contactStatus: ContactStatus
  note: string
  createdAt: string
  updatedAt: string
}

export interface RentalMeta {
  target: string
  budgetMax: number
  occupants: string
  commuteLimitMinutes: number
  commuteNote: string
}

export interface RentalData {
  version: number
  updatedAt: string
  meta: RentalMeta
  requirements: Requirement[]
  listings: Listing[]
}

export const CONTACT_LABELS: Record<ContactStatus, string> = {
  uncontacted: '未联系',
  contacted: '已联系',
  toiletConfirmed: '蹲厕已确认',
  viewingScheduled: '已约看',
  rejected: '已淘汰',
}

export const CHECK_LABELS: Record<CheckStatus, string> = {
  match: '符合',
  mismatch: '不符合',
  unknown: '待确认',
}

export const PRIORITY_LABELS: Record<Priority, string> = {
  P0: 'P0 硬性条件',
  P1: 'P1 优先条件',
  P2: 'P2 可妥协',
  P3: 'P3 签约前确认',
}

export const PRIORITY_TITLES: Record<Priority, string> = {
  P0: '硬性条件',
  P1: '优先条件',
  P2: '可妥协',
  P3: '签约前确认',
}
