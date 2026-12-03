import { describe, expect, it } from 'vitest'
import type { RentalData } from '../types'
import { DRAFT_KEY, clearDraft, loadDraft, saveDraft } from './drafts'

class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  failWrites = false
  get length() {
    return this.map.size
  }
  clear() {
    this.map.clear()
  }
  getItem(key: string) {
    return this.map.get(key) ?? null
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null
  }
  removeItem(key: string) {
    this.map.delete(key)
  }
  setItem(key: string, value: string) {
    if (this.failWrites) throw new Error('QuotaExceededError')
    this.map.set(key, value)
  }
}

function data(version = 3): RentalData {
  return {
    version,
    updatedAt: '2026-12-03',
    meta: {
      target: '示例站',
      budgetMax: 3000,
      occupants: '',
      commuteLimitMinutes: 55,
      commuteNote: '',
    },
    requirements: [],
    listings: [
      {
        id: 'l1',
        title: '示例花园',
        community: '示例花园',
        district: '',
        area: '',
        rent: 2000,
        layout: '2室1厅',
        sizeSqm: 60,
        floor: '',
        totalFloors: null,
        hasElevator: true,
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
        source: { platform: '', url: '' },
        checks: [],
        contactStatus: 'uncontacted',
        note: '',
        createdAt: '',
        updatedAt: '',
      },
    ],
  }
}

const payload = { data: data(), sourceSha: 'sha-1', sourceVersion: 3 }

describe('加密草稿', () => {
  it('草稿可按同一口令读回', async () => {
    const storage = new MemoryStorage()
    await saveDraft('abc', payload, storage, 100000)
    const loaded = await loadDraft('abc', storage)
    expect(loaded?.sourceSha).toBe('sha-1')
    expect(loaded?.data.listings[0].title).toBe('示例花园')
  })

  it('换口令读草稿失败', async () => {
    const storage = new MemoryStorage()
    await saveDraft('abc', payload, storage, 100000)
    await expect(loadDraft('xyz', storage)).rejects.toThrow('口令错误或数据已损坏')
  })

  it('草稿存储值不含明文与房源标题', async () => {
    const storage = new MemoryStorage()
    await saveDraft('abc', payload, storage, 100000)
    const raw = storage.getItem(DRAFT_KEY) ?? ''
    expect(raw).toContain('ciphertext')
    expect(raw).not.toContain('示例花园')
  })

  it('存储写入抛错时 saveDraft 抛出，供 UI 提示未落盘', async () => {
    const storage = new MemoryStorage()
    storage.failWrites = true
    await expect(saveDraft('abc', payload, storage, 100000)).rejects.toThrow('草稿未落盘')
  })

  it('旧键 rental-draft-v1 不被读取', async () => {
    const storage = new MemoryStorage()
    storage.setItem('rental-draft-v1', JSON.stringify({ data: data(), sourceSha: 'old' }))
    expect(await loadDraft('abc', storage)).toBeNull()
  })

  it('无草稿时返回 null', async () => {
    expect(await loadDraft('abc', new MemoryStorage())).toBeNull()
  })

  it('清除后读不到', async () => {
    const storage = new MemoryStorage()
    await saveDraft('abc', payload, storage, 100000)
    clearDraft(storage)
    expect(await loadDraft('abc', storage)).toBeNull()
  })
})
