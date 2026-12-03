import { describe, expect, it } from 'vitest'
import type { Listing, RentalData, Requirement } from '../types'
import {
  emptyListing,
  p0Mismatches,
  removeRequirement,
  sortListings,
  unknownCount,
  upsertListing,
} from './query'

function requirement(id: string, priority: Requirement['priority']): Requirement {
  return { id, priority, name: id, standard: '', verify: '', note: '' }
}

function listing(overrides: Partial<Listing> & { id: string }): Listing {
  return {
    title: overrides.id,
    community: '',
    district: '',
    area: '',
    rent: 2000,
    layout: '2室1厅',
    sizeSqm: 60,
    floor: '中层',
    totalFloors: 10,
    hasElevator: true,
    facing: '南',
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
      commuteEstimateMinutes: 50,
      commuteVerified: false,
    },
    source: { platform: '房天下', url: '' },
    checks: [],
    contactStatus: 'uncontacted',
    note: '',
    createdAt: '',
    updatedAt: '',
    ...overrides,
  }
}

const data: RentalData = {
  version: 1,
  updatedAt: '',
  meta: { target: '', budgetMax: 3000, occupants: '', commuteLimitMinutes: 55, commuteNote: '' },
  requirements: [requirement('p0-a', 'P0'), requirement('p0-b', 'P0'), requirement('p1-c', 'P1')],
  listings: [],
}

describe('房源查询', () => {
  it('统计 P0 不符合项', () => {
    const item = listing({
      id: 'l1',
      checks: [
        { requirementId: 'p0-a', status: 'mismatch' },
        { requirementId: 'p0-b', status: 'match' },
        { requirementId: 'p1-c', status: 'mismatch' },
      ],
    })
    expect(p0Mismatches(item, data)).toHaveLength(1)
    expect(unknownCount(item, data)).toBe(0)
  })

  it('未写的 check 视为待确认', () => {
    const item = listing({ id: 'l2', checks: [] })
    expect(unknownCount(item, data)).toBe(3)
  })

  it('推荐排序优先 P0 不符合少的房源', () => {
    const bad = listing({
      id: 'bad',
      rent: 1000,
      checks: [{ requirementId: 'p0-a', status: 'mismatch' }],
    })
    const good = listing({ id: 'good', rent: 2900, checks: [] })
    const sorted = sortListings([bad, good], data, 'recommended')
    expect(sorted.map((item) => item.id)).toEqual(['good', 'bad'])
  })

  it('删除条件时级联清理 check', () => {
    const item = listing({
      id: 'l3',
      checks: [
        { requirementId: 'p0-a', status: 'match' },
        { requirementId: 'p0-b', status: 'match' },
      ],
    })
    const next = removeRequirement({ ...data, listings: [item] }, 'p0-a')
    expect(next.requirements.map((req) => req.id)).toEqual(['p0-b', 'p1-c'])
    expect(next.listings[0].checks.map((check) => check.requirementId)).toEqual(['p0-b'])
  })

  it('新增与更新走同一入口', () => {
    const a = listing({ id: 'a' })
    const b = listing({ id: 'b' })
    expect(upsertListing([], a)).toHaveLength(1)
    const updated = { ...a, rent: 9999 }
    expect(upsertListing([a, b], updated).find((item) => item.id === 'a')?.rent).toBe(9999)
  })

  it('新建空房源不预填真实地区或平台', () => {
    const empty = emptyListing(data)
    expect(empty.district).toBe('')
    expect(empty.source.platform).toBe('')
  })
})
