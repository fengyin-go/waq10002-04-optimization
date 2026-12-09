import type { CheckRecord } from './types'

// 区段核对受理记录独立落盘，不与业务条目混在一起；
// 另一个标签页撤回路线时通过 storage 事件让本页缓存失效。
const STORAGE_KEY = 'pipeline-patrol:segment-check-records'

function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear() {
      map.clear()
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null
    },
    key(index: number) {
      return [...map.keys()][index] ?? null
    },
    removeItem(key: string) {
      map.delete(key)
    },
    setItem(key: string, value: string) {
      map.set(key, value)
    },
  }
}

function resolveStorage(): Storage | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage
  }
  if (typeof globalThis !== 'undefined' && (globalThis as { localStorage?: Storage }).localStorage) {
    return (globalThis as { localStorage: Storage }).localStorage
  }
  return memoryStorage()
}

const storage = resolveStorage()
let cache: CheckRecord[] | null = null

function read(): CheckRecord[] {
  if (cache !== null) return cache
  const raw = storage?.getItem(STORAGE_KEY)
  if (!raw) {
    cache = []
    return cache
  }
  try {
    cache = JSON.parse(raw) as CheckRecord[]
  } catch {
    cache = []
  }
  return cache
}

function write(records: CheckRecord[]): void {
  cache = records
  storage?.setItem(STORAGE_KEY, JSON.stringify(records))
}

/** 跨标签页：另一处落盘后本页丢弃缓存，下一次读取拿到最新数据。 */
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) cache = null
  })
}

export function listCheckRecords(): CheckRecord[] {
  return read().map((record) => ({ ...record, coveredSegmentNos: [...record.coveredSegmentNos] }))
}

export function saveCheckRecords(records: CheckRecord[]): void {
  write(records.map((record) => ({ ...record, coveredSegmentNos: [...record.coveredSegmentNos] })))
}

export function appendCheckRecord(record: CheckRecord): CheckRecord {
  write([...read(), { ...record, coveredSegmentNos: [...record.coveredSegmentNos] }])
  return record
}

export function resetCheckRecords(): CheckRecord[] {
  write([])
  return []
}

export function checkStorageKey(): string {
  return STORAGE_KEY
}
