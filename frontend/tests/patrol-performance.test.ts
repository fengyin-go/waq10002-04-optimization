import { describe, it, expect, beforeEach } from 'vitest'

import { listEntries, runAction } from '@/api/local-service'
import {
  confirmSegmentCheck,
  findRouteByCode,
  listCheckRecordsByRoute,
  listCheckRecordsBySegment,
  resolveRouteCheck,
} from '@/api/segment-check-service'
import { resetRows, listRows, saveRows } from '@/data/local-store'
import { resetCheckRecords } from '@/data/check-store'
import { MODULES } from '@/data/modules'
import {
  BENCHMARK_NORTH_TOTAL,
  BENCHMARK_PATROL_TOTAL,
} from '@/data/benchmark-data'
import {
  MAX_MOUNTED_ROWS,
  ROW_HEIGHT,
  computeVirtualWindow,
  scrollTopForIndex,
} from '@/views/virtual-window'
import { saveListViewState, loadListViewState, clearListViewState } from '@/views/list-view-state'
import {
  findSameStakeSegments,
  matchCoveredSegments,
  parseCoverage,
} from '@/domain/segment-check'
import type { EntryRow } from '@/data/types'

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

describe('基准数据：8000 条路线与南北共桩号区段', () => {
  beforeEach(() => {
    MODULES.forEach((m) => resetRows(m.key))
    resetCheckRecords()
  })

  it('巡检路线共 8000 条，北段、南段各 4000 条', () => {
    const all = listRows('patrol')
    expect(all).toHaveLength(BENCHMARK_PATROL_TOTAL)
    const north = listEntries('patrol', { 路线名称: '北段' })
    expect(north.total).toBe(BENCHMARK_NORTH_TOTAL)
    expect(north.items).toHaveLength(BENCHMARK_NORTH_TOTAL)
    const south = listEntries('patrol', { 路线名称: '南段' })
    expect(south.total).toBe(BENCHMARK_NORTH_TOTAL)
  })

  it('北段筛选结果的最后一条路线 PATR-4000 存在且仍可办理', () => {
    const north = listEntries('patrol', { 路线名称: '北段' })
    const last = north.items[north.items.length - 1]
    expect(last['登记编号']).toBe('PATR-4000')
    expect(last.status).toBe('待确认')
    const detail = resolveRouteCheck(Number(last.id))
    expect(detail).not.toBeNull()
    expect(detail!.withdrawable).toBe(true)
  })

  it('南北区段成对出现：起止桩号相同、区段编号不同', () => {
    const segments = listRows('segment')
    const north = segments.find((s) => s['区段编号'] === 'SEGM-N001')!
    const south = segments.find((s) => s['区段编号'] === 'SEGM-S001')!
    expect(north['起点桩号']).toBe(south['起点桩号'])
    expect(north['终点桩号']).toBe(south['终点桩号'])
    const sameStake = findSameStakeSegments(north, segments)
    expect(sameStake.map((s) => s['区段编号'])).toContain('SEGM-S001')
    expect(sameStake.map((s) => s['区段编号'])).not.toContain('SEGM-N001')
  })
})

describe('虚拟滚动窗口：同时挂载不超过 80 行', () => {
  const total = BENCHMARK_NORTH_TOTAL
  const viewportHeight = 480

  it('顶部窗口挂载行数远小于 80，且总数不被裁剪', () => {
    const win = computeVirtualWindow({ total, scrollTop: 0, viewportHeight })
    expect(win.mountedCount).toBeLessThanOrEqual(MAX_MOUNTED_ROWS)
    expect(win.startIndex).toBe(0)
    expect(win.endIndex - win.startIndex).toBe(win.mountedCount)
  })

  it('滚动到任意位置挂载行数都不超过 80', () => {
    for (const scrollTop of [0, 460, 4600, 23000, 92000, 183520]) {
      const win = computeVirtualWindow({ total, scrollTop, viewportHeight })
      expect(win.mountedCount).toBeLessThanOrEqual(MAX_MOUNTED_ROWS)
      expect(win.endIndex).toBeLessThanOrEqual(total)
    }
  })

  it('跳到尾项时最后一条记录在挂载窗口内，不会因虚拟裁剪漏掉', () => {
    const scrollTop = scrollTopForIndex(total - 1, total, viewportHeight)
    const win = computeVirtualWindow({ total, scrollTop, viewportHeight })
    expect(win.mountedCount).toBeLessThanOrEqual(MAX_MOUNTED_ROWS)
    expect(win.endIndex).toBe(total)
    expect(win.startIndex).toBeLessThan(total - 1)
  })

  it('超高视口下仍被硬限制在 80 行以内', () => {
    const win = computeVirtualWindow({ total, scrollTop: 0, viewportHeight: 4000 })
    expect(win.mountedCount).toBe(MAX_MOUNTED_ROWS)
  })

  it('占位高度之和等于未挂载行撑出的滚动行程', () => {
    const win = computeVirtualWindow({ total, scrollTop: 10000, viewportHeight })
    const mountedHeight = win.mountedCount * ROW_HEIGHT
    expect(win.topPadding + mountedHeight + win.bottomPadding).toBe(total * ROW_HEIGHT)
  })

  it('空结果返回零窗口', () => {
    const win = computeVirtualWindow({ total: 0, scrollTop: 0, viewportHeight })
    expect(win.mountedCount).toBe(0)
    expect(win.topPadding).toBe(0)
    expect(win.bottomPadding).toBe(0)
  })
})

describe('管线区段办理确认', () => {
  beforeEach(() => {
    MODULES.forEach((m) => resetRows(m.key))
    resetCheckRecords()
  })

  it('确认北段路线只确认北段区段，同桩号南段保持待确认', () => {
    const route = findRouteByCode('PATR-4000')!
    expect(route['覆盖区段']).toBe('SEGM-N020')
    const result = confirmSegmentCheck(Number(route.id), 'SEGM-N020')
    expect(result.ok).toBe(true)
    expect(result.record?.outcome).toBe('已受理')
    expect(result.record?.routeCode).toBe('PATR-4000')
    expect(result.record?.coveredSegmentNos).toEqual(['SEGM-N020'])

    const segments = listRows('segment')
    const north = segments.find((s) => s['区段编号'] === 'SEGM-N020')!
    const south = segments.find((s) => s['区段编号'] === 'SEGM-S020')!
    expect(north.status).toBe('已确认')
    expect(south.status).toBe('待确认')

    // 区段上能查到实际受理的路线编号与覆盖范围
    const records = listCheckRecordsBySegment('SEGM-N020')
    expect(records).toHaveLength(1)
    expect(records[0].routeCode).toBe('PATR-4000')
    expect(records[0].coveredSegmentNos).toContain('SEGM-N020')
    expect(records[0].startStake).toBe(north['起点桩号'])
  })

  it('路线不覆盖的区段不能办理确认', () => {
    const route = findRouteByCode('PATR-4000')!
    const result = confirmSegmentCheck(Number(route.id), 'SEGM-S020')
    expect(result.ok).toBe(false)
    expect(listCheckRecordsBySegment('SEGM-S020')).toHaveLength(0)
    const south = listRows('segment').find((s) => s['区段编号'] === 'SEGM-S020')!
    expect(south.status).toBe('待确认')
  })

  it('覆盖解析按区段编号精确匹配，不靠桩号推断', () => {
    const route = findRouteByCode('PATR-4000')!
    const segments = listRows('segment')
    const covered = matchCoveredSegments(String(route['覆盖区段']), segments)
    expect(covered.map((s) => s['区段编号'])).toEqual(['SEGM-N020'])
    expect(parseCoverage('SEGM-N001, SEGM-N002、SEGM-N003')).toEqual([
      'SEGM-N001',
      'SEGM-N002',
      'SEGM-N003',
    ])
  })

  it('重复确认幂等，不重复落受理单', () => {
    const route = findRouteByCode('PATR-4000')!
    confirmSegmentCheck(Number(route.id), 'SEGM-N020')
    confirmSegmentCheck(Number(route.id), 'SEGM-N020')
    expect(listCheckRecordsBySegment('SEGM-N020')).toHaveLength(1)
  })
})

describe('路线撤回与区段确认相遇的冲突处理', () => {
  beforeEach(() => {
    MODULES.forEach((m) => resetRows(m.key))
    resetCheckRecords()
  })

  it('先确认成功后撤回：已办成结果仍可查到，区段保持已确认', () => {
    const route = findRouteByCode('PATR-4000')!
    const confirm = confirmSegmentCheck(Number(route.id), 'SEGM-N020')
    expect(confirm.ok).toBe(true)

    const withdraw = runAction('patrol', Number(route.id), '撤回记录')
    expect(withdraw.ok).toBe(true)

    const segment = listRows('segment').find((s) => s['区段编号'] === 'SEGM-N020')!
    expect(segment.status).toBe('已确认')

    const records = listCheckRecordsByRoute(Number(route.id))
    expect(records.some((r) => r.outcome === '已受理')).toBe(true)
    const bySegment = listCheckRecordsBySegment('SEGM-N020')
    expect(bySegment[0].routeCode).toBe('PATR-4000')

    // 撤回后仍能按编号找回原路线
    const found = findRouteByCode('PATR-4000')
    expect(found).not.toBeNull()
    expect(found!.status).toBe('已撤回')
  })

  it('先撤回后确认：受理留痕、区段保持待确认，可找回原路线与本次结论', () => {
    const route = findRouteByCode('PATR-4000')!
    const withdraw = runAction('patrol', Number(route.id), '撤回记录')
    expect(withdraw.ok).toBe(true)

    const result = confirmSegmentCheck(Number(route.id), 'SEGM-N020')
    expect(result.ok).toBe(false)
    expect(result.record?.outcome).toBe('待确认冲突')
    expect(result.record?.routeCode).toBe('PATR-4000')
    expect(result.record?.coveredSegmentNos).toEqual(['SEGM-N020'])

    const segment = listRows('segment').find((s) => s['区段编号'] === 'SEGM-N020')!
    expect(segment.status).toBe('待确认')
    // 同桩号南段同样保持待确认
    const south = listRows('segment').find((s) => s['区段编号'] === 'SEGM-S020')!
    expect(south.status).toBe('待确认')

    const records = listCheckRecordsByRoute(Number(route.id))
    expect(records).toHaveLength(1)
    expect(records[0].outcome).toBe('待确认冲突')
    expect(records[0].note).toContain('SEGM-N020')

    const found = findRouteByCode('PATR-4000')
    expect(found).not.toBeNull()
    expect(found!.status).toBe('已撤回')
  })

  it('冲突留痕后该路线重新可用时仍可正常办理', () => {
    const route = findRouteByCode('PATR-4000')!
    runAction('patrol', Number(route.id), '撤回记录')
    const blocked = confirmSegmentCheck(Number(route.id), 'SEGM-N020')
    expect(blocked.ok).toBe(false)

    // 值班员重新提交确认，路线回到待确认
    runAction('patrol', Number(route.id), '提交确认')
    const retry = confirmSegmentCheck(Number(route.id), 'SEGM-N020')
    expect(retry.ok).toBe(true)
    const outcomes = listCheckRecordsByRoute(Number(route.id)).map((r) => r.outcome)
    expect(outcomes).toContain('待确认冲突')
    expect(outcomes).toContain('已受理')
  })
})

describe('全部匹配路线按编号定位，含列表最后一条', () => {
  beforeEach(() => {
    MODULES.forEach((m) => resetRows(m.key))
    resetCheckRecords()
  })

  it('按编号能定位到北段筛选结果的最后一条', () => {
    const north = listEntries('patrol', { 路线名称: '北段' })
    const target = findRouteByCode('PATR-4000')!
    const index = north.items.findIndex((row) => Number(row.id) === Number(target.id))
    expect(index).toBe(north.items.length - 1)
    const scrollTop = scrollTopForIndex(index, north.total, 480)
    const win = computeVirtualWindow({ total: north.total, scrollTop, viewportHeight: 480 })
    expect(index).toBeGreaterThanOrEqual(win.startIndex)
    expect(index).toBeLessThan(win.endIndex)
  })

  it('筛选结果总数始终是 4000，虚拟挂载不改变结果集', () => {
    const north = listEntries('patrol', { 路线名称: '北段' })
    expect(north.total).toBe(4000)
    expect(north.items).toHaveLength(4000)
    const win = computeVirtualWindow({ total: north.total, scrollTop: 0, viewportHeight: 480 })
    expect(win.mountedCount).toBeLessThanOrEqual(80)
  })

  it('编号不在当前筛选结果时给出区别于“数据不存在”的判断', () => {
    const north = listEntries('patrol', { 路线名称: '北段' })
    const southRoute = findRouteByCode('PATR-4001')!
    expect(southRoute['路线名称']).toContain('南段')
    expect(north.items.findIndex((row) => Number(row.id) === Number(southRoute.id))).toBe(-1)
  })
})

describe('列表视图状态持久化：返回原查询找回筛选与已选路线', () => {
  it('筛选、已选路线与滚动位置可原样还原', () => {
    const storage = memoryStorage()
    saveListViewState(
      'patrol',
      { filters: { 路线名称: '北段' }, selectedId: 4000, scrollTop: 183520 },
      storage,
    )
    const restored = loadListViewState('patrol', storage)!
    expect(restored.filters).toEqual({ 路线名称: '北段' })
    expect(restored.selectedId).toBe(4000)
    expect(restored.scrollTop).toBe(183520)
  })

  it('损坏的状态数据安全回退为空', () => {
    const storage = memoryStorage()
    storage.setItem('pipeline-patrol:list-state:patrol', '{broken')
    expect(loadListViewState('patrol', storage)).toBeNull()
  })

  it('清除状态后不再恢复', () => {
    const storage = memoryStorage()
    saveListViewState(
      'patrol',
      { filters: { 路线名称: '北段' }, selectedId: 1, scrollTop: 100 },
      storage,
    )
    clearListViewState('patrol', storage)
    expect(loadListViewState('patrol', storage)).toBeNull()
  })
})

describe('办理后返回列表的数据一致性', () => {
  beforeEach(() => {
    MODULES.forEach((m) => resetRows(m.key))
    resetCheckRecords()
  })

  it('区段确认后返回巡检路线列表，筛选总数与原查询一致', () => {
    const route = findRouteByCode('PATR-4000')!
    confirmSegmentCheck(Number(route.id), 'SEGM-N020')
    const north = listEntries('patrol', { 路线名称: '北段' })
    expect(north.total).toBe(4000)
    const confirmed = north.items.find((r) => Number(r.id) === Number(route.id))!
    expect(confirmed.status).toBe('已确认')
  })

  it('受理记录中的覆盖范围与路线登记覆盖区段保持一致', () => {
    const route = findRouteByCode('PATR-4000')!
    confirmSegmentCheck(Number(route.id), 'SEGM-N020')
    const record = listCheckRecordsBySegment('SEGM-N020')[0]
    expect(record.coverage).toBe(String(route['覆盖区段']))
    const detail = resolveRouteCheck(Number(route.id))!
    expect(detail.coveredSegments.map((s: EntryRow) => s['区段编号'])).toEqual(['SEGM-N020'])
    // 同桩号南段出现在“不联动”提示里
    expect(detail.sameStakeSegments.map((s) => s['区段编号'])).toContain('SEGM-S020')
  })

  it('另一条覆盖别处但桩号相同的路线办理时不波及已有区段状态', () => {
    // 先用 4000 确认 N020
    const routeA = findRouteByCode('PATR-4000')!
    confirmSegmentCheck(Number(routeA.id), 'SEGM-N020')
    // 找一条覆盖 N019 的北段路线（i % 20 === 19 → 覆盖 N020；i % 20 === 18 → N019）
    const routeB = listRows('patrol').find(
      (r) => r['覆盖区段'] === 'SEGM-N019' && r.status === '待确认',
    )
    expect(routeB).toBeDefined()
    const result = confirmSegmentCheck(Number(routeB!.id), 'SEGM-N019')
    expect(result.ok).toBe(true)
    const segments = listRows('segment')
    expect(segments.find((s) => s['区段编号'] === 'SEGM-N020')!.status).toBe('已确认')
    expect(segments.find((s) => s['区段编号'] === 'SEGM-N019')!.status).toBe('已确认')
    expect(segments.find((s) => s['区段编号'] === 'SEGM-S019')!.status).toBe('待确认')
    expect(segments.find((s) => s['区段编号'] === 'SEGM-S020')!.status).toBe('待确认')
  })

  it('保存操作不会丢失其它模块数据', () => {
    const before = listRows('segment').length
    const route = findRouteByCode('PATR-4000')!
    confirmSegmentCheck(Number(route.id), 'SEGM-N020')
    expect(listRows('segment').length).toBe(before)
    expect(listRows('patrol')).toHaveLength(BENCHMARK_PATROL_TOTAL)
    // saveRows 覆盖写仍保留全量模块
    const patrols = listRows('patrol')
    saveRows('patrol', patrols)
    expect(listRows('segment').length).toBe(before)
  })
})
