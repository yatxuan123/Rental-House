import type { RentalData } from '../types'

export type LockPhase = 'demo' | 'unlocking' | 'unlocked' | 'offline' | 'conflict' | 'locked-error'

export interface LockState {
  phase: LockPhase
  data: RentalData | null
  sourceSha: string
  dirty: boolean
  message: string
  requestSeq: number
}

export type LockEvent =
  | { type: 'UNLOCK_START' }
  | { type: 'UNLOCK_OK'; data: RentalData; sha: string; requestSeq: number }
  | { type: 'UNLOCK_OFFLINE'; data: RentalData; sha: string; requestSeq: number }
  | { type: 'UNLOCK_FAIL'; message: string; requestSeq: number }
  | { type: 'LOCK' }
  | { type: 'EDIT'; data: RentalData }
  | { type: 'SAVED'; data: RentalData; sha: string }
  | { type: 'CONFLICT'; message: string }

export function createLockState(): LockState {
  return {
    phase: 'demo',
    data: null,
    sourceSha: '',
    dirty: false,
    message: '',
    requestSeq: 0,
  }
}

export function reduceLock(state: LockState, event: LockEvent): LockState {
  switch (event.type) {
    case 'UNLOCK_START':
      return {
        ...state,
        phase: 'unlocking',
        message: '正在读取并解密',
        requestSeq: state.requestSeq + 1,
      }
    case 'UNLOCK_OK':
      if (event.requestSeq !== state.requestSeq) return state
      return {
        phase: 'unlocked',
        data: event.data,
        sourceSha: event.sha,
        dirty: false,
        message: `已解锁 v${event.data.version}`,
        requestSeq: state.requestSeq,
      }
    case 'UNLOCK_OFFLINE':
      if (event.requestSeq !== state.requestSeq) return state
      return {
        ...state,
        phase: 'offline',
        data: event.data,
        sourceSha: event.sha,
        dirty: false,
        message: '离线草稿，未核对远端',
      }
    case 'UNLOCK_FAIL':
      if (event.requestSeq !== state.requestSeq) return state
      return {
        ...state,
        phase: 'locked-error',
        data: null,
        sourceSha: '',
        dirty: false,
        message: event.message,
      }
    case 'LOCK':
      // 递增请求序号，让锁定前发出的在途请求全部作废
      return { ...createLockState(), requestSeq: state.requestSeq + 1 }
    case 'EDIT':
      if (state.phase !== 'unlocked' && state.phase !== 'offline' && state.phase !== 'conflict') {
        return state
      }
      return { ...state, data: event.data, dirty: true, message: '有未保存的修改' }
    case 'SAVED':
      return {
        ...state,
        phase: 'unlocked',
        data: event.data,
        sourceSha: event.sha,
        dirty: false,
        message: `已保存到 GitHub v${event.data.version}`,
      }
    case 'CONFLICT':
      return { ...state, phase: 'conflict', dirty: true, message: event.message }
    default:
      return state
  }
}

// 保存请求在途时用户可能继续编辑；成功回执不能把新编辑覆盖回已保存的旧快照
export function applySaveResult(
  state: LockState,
  saved: RentalData,
  sha: string,
  hasNewerEdits: boolean,
): LockState {
  if (!hasNewerEdits) return reduceLock(state, { type: 'SAVED', data: saved, sha })
  if (!state.data) return state
  return {
    ...state,
    phase: 'unlocked',
    data: { ...state.data, version: saved.version },
    sourceSha: sha,
    dirty: true,
    message: `已保存 v${saved.version}，当前还有未保存的修改`,
  }
}
