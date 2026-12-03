import type {
  CheckStatus,
  ContactStatus,
  Listing,
  ListingCheck,
  Priority,
  RentalData,
  Requirement,
  TriState,
} from '../types'

const PRIORITIES: Priority[] = ['P0', 'P1', 'P2', 'P3']
const CHECK_STATUSES: CheckStatus[] = ['match', 'mismatch', 'unknown']
const TRI_STATES: TriState[] = ['yes', 'no', 'undetermined']
const CONTACT_STATUSES: ContactStatus[] = [
  'uncontacted',
  'contacted',
  'toiletConfirmed',
  'viewingScheduled',
  'rejected',
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function boolOrNull(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback
}

function parseRequirement(raw: unknown): Requirement | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id) return null
  return {
    id: raw.id,
    priority: oneOf(raw.priority, PRIORITIES, 'P0'),
    name: str(raw.name, raw.id),
    standard: str(raw.standard),
    verify: str(raw.verify),
    note: str(raw.note),
  }
}

function parseCheck(raw: unknown): ListingCheck | null {
  if (!isRecord(raw) || typeof raw.requirementId !== 'string' || !raw.requirementId) return null
  return {
    requirementId: raw.requirementId,
    status: oneOf(raw.status, CHECK_STATUSES, 'unknown'),
  }
}

function parseListing(raw: unknown): Listing | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id) return null
  if (typeof raw.title !== 'string') return null
  const location = isRecord(raw.location) ? raw.location : {}
  const source = isRecord(raw.source) ? raw.source : {}
  const metroLines = Array.isArray(location.metroLines)
    ? location.metroLines.filter((line): line is string => typeof line === 'string')
    : []
  const checks = Array.isArray(raw.checks)
    ? raw.checks.map(parseCheck).filter((check): check is ListingCheck => check !== null)
    : []
  return {
    id: raw.id,
    title: raw.title,
    community: str(raw.community),
    district: str(raw.district),
    area: str(raw.area),
    rent: num(raw.rent) ?? 0,
    layout: str(raw.layout),
    sizeSqm: num(raw.sizeSqm),
    floor: str(raw.floor),
    totalFloors: num(raw.totalFloors),
    hasElevator: boolOrNull(raw.hasElevator),
    facing: str(raw.facing),
    gas: oneOf(raw.gas, TRI_STATES, 'undetermined'),
    toilet: oneOf(raw.toilet, TRI_STATES, 'undetermined'),
    balcony: oneOf(raw.balcony, TRI_STATES, 'undetermined'),
    location: {
      address: str(location.address),
      nearestStation: str(location.nearestStation),
      metroLines,
      walkToStationMeters: num(location.walkToStationMeters),
      transfer: str(location.transfer),
      stationsToFubao: num(location.stationsToFubao),
      commuteEstimateMinutes: num(location.commuteEstimateMinutes),
      commuteVerified: location.commuteVerified === true,
    },
    source: {
      platform: str(source.platform),
      url: str(source.url),
    },
    checks,
    contactStatus: oneOf(raw.contactStatus, CONTACT_STATUSES, 'uncontacted'),
    note: str(raw.note),
    createdAt: str(raw.createdAt),
    updatedAt: str(raw.updatedAt),
  }
}

export function parseRentalData(raw: unknown, source = '数据'): RentalData {
  if (!isRecord(raw)) throw new Error(`${source}格式无效：不是对象`)
  if (!Array.isArray(raw.requirements)) throw new Error(`${source}格式无效：缺少 requirements 数组`)
  if (!Array.isArray(raw.listings)) throw new Error(`${source}格式无效：缺少 listings 数组`)

  const requirements = raw.requirements
    .map(parseRequirement)
    .filter((req): req is Requirement => req !== null)
  const requirementIds = new Set(requirements.map((req) => req.id))

  const listings = raw.listings
    .map(parseListing)
    .filter((listing): listing is Listing => listing !== null)
    .map((listing) => ({
      ...listing,
      checks: listing.checks.filter((check) => requirementIds.has(check.requirementId)),
    }))

  const version = raw.version
  if (version !== undefined && (!Number.isInteger(version) || (version as number) < 1)) {
    throw new Error(`${source}格式无效：version 必须是大于 0 的整数`)
  }

  const meta = isRecord(raw.meta) ? raw.meta : {}
  return {
    version: typeof version === 'number' ? version : 1,
    updatedAt: str(raw.updatedAt),
    meta: {
      target: str(meta.target, '福保地铁站'),
      budgetMax: num(meta.budgetMax) ?? 3000,
      occupants: str(meta.occupants, ''),
      commuteLimitMinutes: num(meta.commuteLimitMinutes) ?? 55,
      commuteNote: str(meta.commuteNote),
    },
    requirements,
    listings,
  }
}

export function serializeRentalData(data: RentalData): string {
  return JSON.stringify(data, null, 2) + '\n'
}

export function parseDemoData(raw: unknown): RentalData {
  return parseRentalData(raw, '模拟数据')
}
