import type { EntryRow } from './types'

// 性能基准数据：8000 条巡检路线（北段 4000 + 南段 4000），
// 以及 20 对南北共桩号的管线区段，用于验证大列表虚拟滚动与区段核对链路。

export const BENCHMARK_PATROL_TOTAL = 8000
export const BENCHMARK_NORTH_TOTAL = 4000
export const BENCHMARK_SEGMENT_PAIRS = 20
const BENCHMARK_FIRST_SEGMENT_ID = 4

function pad(value: number, size = 4): string {
  return String(value).padStart(size, '0')
}

function patrolStatus(id: number): string {
  // 最后一条北段路线必须保持可办理，便于“跳到尾项后发起核对”的验收链路。
  if (id === BENCHMARK_NORTH_TOTAL) return '待确认'
  if (id % 17 === 0) return '已撤回'
  if (id % 13 === 0) return '已确认'
  if (id % 11 === 0) return '草稿'
  return '待确认'
}

function isPending(status: string): boolean {
  return status !== '已确认' && status !== '已撤回'
}

function buildPatrolRow(id: number, name: string, coveredSegment: string): EntryRow {
  const status = patrolStatus(id)
  const frequencies = ['每日一次', '每周一次', '每月一次']
  return {
    id,
    status,
    pending: isPending(status),
    abnormal: status === '已撤回',
    路线名称: name,
    覆盖区段: coveredSegment,
    巡检频次: frequencies[id % frequencies.length],
    登记编号: `PATR-${pad(id)}`,
    负责人: `值班员${pad(id % 30 + 1, 2)}`,
    生效版本: `V${pad((id % 5) + 1, 1)}`,
    附注: `${name.startsWith('北段') ? '北段' : '南段'}管网巡检`,
  }
}

/** 8000 条巡检路线：id 1..4000 为北段，4001..8000 为南段。 */
export function buildBenchmarkPatrols(): EntryRow[] {
  const rows: EntryRow[] = []
  for (let i = 1; i <= BENCHMARK_NORTH_TOTAL; i += 1) {
    const segmentNo = `SEGM-N${pad(((i - 1) % BENCHMARK_SEGMENT_PAIRS) + 1, 3)}`
    rows.push(buildPatrolRow(i, `北段巡检路线-${pad(i)}`, segmentNo))
  }
  for (let j = 1; j <= BENCHMARK_NORTH_TOTAL; j += 1) {
    const id = BENCHMARK_NORTH_TOTAL + j
    const segmentNo = `SEGM-S${pad(((j - 1) % BENCHMARK_SEGMENT_PAIRS) + 1, 3)}`
    rows.push(buildPatrolRow(id, `南段巡检路线-${pad(j)}`, segmentNo))
  }
  return rows
}

/** 20 对南北区段：同一对的起止桩号完全相同，区段编号不同、覆盖方向不同。 */
export function buildBenchmarkSegments(): EntryRow[] {
  const rows: EntryRow[] = []
  for (let pair = 1; pair <= BENCHMARK_SEGMENT_PAIRS; pair += 1) {
    const startStake = `K${pair - 1}+000`
    const endStake = `K${pair}+000`
    for (const direction of ['N', 'S'] as const) {
      const segmentNo = `SEGM-${direction}${pad(pair, 3)}`
      rows.push({
        id: BENCHMARK_FIRST_SEGMENT_ID + (pair - 1) * 2 + (direction === 'N' ? 0 : 1),
        status: '待确认',
        pending: true,
        abnormal: false,
        区段编号: segmentNo,
        起点桩号: startStake,
        终点桩号: endStake,
        登记编号: segmentNo,
        负责人: '区段管理员',
        生效版本: 'V1',
        附注: direction === 'N' ? '北段管线' : '南段管线',
      })
    }
  }
  return rows
}
