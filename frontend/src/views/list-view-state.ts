// 列表视图状态持久化：办理区段核对后返回列表，原筛选、已选路线与滚动位置都能找回。

export type ListViewState = {
  filters: Record<string, string>
  selectedId: number | null
  scrollTop: number
}

const PREFIX = 'pipeline-patrol:list-state:'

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

export function resolveSessionStorage(): Storage {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    return window.sessionStorage
  }
  if (typeof globalThis !== 'undefined' && (globalThis as { sessionStorage?: Storage }).sessionStorage) {
    return (globalThis as { sessionStorage: Storage }).sessionStorage
  }
  return memoryStorage()
}

export function stateKey(moduleKey: string): string {
  return `${PREFIX}${moduleKey}`
}

export function saveListViewState(
  moduleKey: string,
  state: ListViewState,
  storage: Storage = resolveSessionStorage(),
): void {
  storage.setItem(stateKey(moduleKey), JSON.stringify(state))
}

export function loadListViewState(
  moduleKey: string,
  storage: Storage = resolveSessionStorage(),
): ListViewState | null {
  const raw = storage.getItem(stateKey(moduleKey))
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<ListViewState>
    return {
      filters: parsed.filters && typeof parsed.filters === 'object' ? parsed.filters : {},
      selectedId: typeof parsed.selectedId === 'number' ? parsed.selectedId : null,
      scrollTop: typeof parsed.scrollTop === 'number' ? Math.max(0, parsed.scrollTop) : 0,
    }
  } catch {
    return null
  }
}

export function clearListViewState(
  moduleKey: string,
  storage: Storage = resolveSessionStorage(),
): void {
  storage.removeItem(stateKey(moduleKey))
}
