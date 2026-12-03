import { describe, expect, it } from 'vitest'
import type { RentalData } from '../types'
import { applySaveResult, createLockState, reduceLock } from './lockMachine'

function data(version = 1): RentalData {
  return {
    version,
    updatedAt: '',
    meta: { target: '', budgetMax: 3000, occupants: '', commuteLimitMinutes: 55, commuteNote: '' },
    requirements: [],
    listings: [],
  }
}

function unlockedState(version = 1): ReturnType<typeof createLockState> {
  const started = reduceLock(createLockState(), { type: 'UNLOCK_START' })
  return reduceLock(started, {
    type: 'UNLOCK_OK',
    data: data(version),
    sha: 'sha-1',
    requestSeq: started.requestSeq,
  })
}

describe('锁定状态机', () => {
  it('初始为 demo 且无数据', () => {
    const state = createLockState()
    expect(state.phase).toBe('demo')
    expect(state.data).toBeNull()
    expect(state.dirty).toBe(false)
  })

  it('UNLOCK_START 递增 requestSeq', () => {
    const first = reduceLock(createLockState(), { type: 'UNLOCK_START' })
    const second = reduceLock(first, { type: 'UNLOCK_START' })
    expect(first.phase).toBe('unlocking')
    expect(second.requestSeq).toBe(first.requestSeq + 1)
  })

  it('LOCK 后回到 demo，data 与 sourceSha 清空', () => {
    const locked = reduceLock(unlockedState(), { type: 'LOCK' })
    expect(locked.phase).toBe('demo')
    expect(locked.data).toBeNull()
    expect(locked.sourceSha).toBe('')
  })

  it('过期 UNLOCK_OK 被忽略', () => {
    const started = reduceLock(createLockState(), { type: 'UNLOCK_START' })
    const newer = reduceLock(started, { type: 'UNLOCK_START' })
    const result = reduceLock(newer, {
      type: 'UNLOCK_OK',
      data: data(),
      sha: 'sha-1',
      requestSeq: started.requestSeq,
    })
    expect(result.phase).toBe('unlocking')
    expect(result.data).toBeNull()
  })

  it('EDIT 在 demo 态被忽略', () => {
    const state = createLockState()
    const result = reduceLock(state, { type: 'EDIT', data: data(9) })
    expect(result).toBe(state)
  })

  it('CONFLICT 保留 data 与 dirty', () => {
    const edited = reduceLock(unlockedState(), { type: 'EDIT', data: data(2) })
    const conflicted = reduceLock(edited, { type: 'CONFLICT', message: '冲突' })
    expect(conflicted.phase).toBe('conflict')
    expect(conflicted.data?.version).toBe(2)
    expect(conflicted.dirty).toBe(true)
  })

  it('UNLOCK_OFFLINE 标记 offline 且 dirty=false', () => {
    const started = reduceLock(createLockState(), { type: 'UNLOCK_START' })
    const state = reduceLock(started, {
      type: 'UNLOCK_OFFLINE',
      data: data(4),
      sha: 'sha-4',
      requestSeq: started.requestSeq,
    })
    expect(state.phase).toBe('offline')
    expect(state.dirty).toBe(false)
  })

  it('锁定后过期的离线/成功结果都不能恢复数据', () => {
    const started = reduceLock(createLockState(), { type: 'UNLOCK_START' })
    const locked = reduceLock(started, { type: 'LOCK' })
    const offline = reduceLock(locked, {
      type: 'UNLOCK_OFFLINE',
      data: data(4),
      sha: 'sha-4',
      requestSeq: started.requestSeq,
    })
    const ok = reduceLock(locked, {
      type: 'UNLOCK_OK',
      data: data(4),
      sha: 'sha-4',
      requestSeq: started.requestSeq,
    })
    expect(offline.phase).toBe('demo')
    expect(offline.data).toBeNull()
    expect(ok.phase).toBe('demo')
    expect(ok.data).toBeNull()
  })

  it('SAVED 后 dirty=false 并更新 sha', () => {
    const edited = reduceLock(unlockedState(), { type: 'EDIT', data: data(2) })
    const saved = reduceLock(edited, { type: 'SAVED', data: data(2), sha: 'b' })
    expect(saved.dirty).toBe(false)
    expect(saved.sourceSha).toBe('b')
    expect(saved.phase).toBe('unlocked')
  })
})

describe('applySaveResult', () => {
  it('保存期间没有新编辑：进入干净已保存态', () => {
    const edited = reduceLock(unlockedState(), { type: 'EDIT', data: data(2) })
    const saved = applySaveResult(edited, data(2), 'sha-2', false)
    expect(saved.phase).toBe('unlocked')
    expect(saved.dirty).toBe(false)
    expect(saved.sourceSha).toBe('sha-2')
    expect(saved.message).toContain('已保存')
  })

  it('保存期间又有编辑：保留新编辑，只更新基线与版本', () => {
    const newer = { ...data(3), updatedAt: '2026-12-04' }
    const edited = reduceLock(unlockedState(), { type: 'EDIT', data: newer })
    const saved = applySaveResult(edited, data(2), 'sha-2', true)
    expect(saved.data?.updatedAt).toBe('2026-12-04')
    expect(saved.data?.version).toBe(2)
    expect(saved.sourceSha).toBe('sha-2')
    expect(saved.dirty).toBe(true)
    expect(saved.message).toContain('还有未保存的修改')
  })
})
