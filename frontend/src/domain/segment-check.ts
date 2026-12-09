import type { EntryRow } from '@/data/types'

export const SEGMENT_NO_FIELD = '区段编号'
export const START_STAKE_FIELD = '起点桩号'
export const END_STAKE_FIELD = '终点桩号'
export const ROUTE_CODE_FIELD = '登记编号'
export const ROUTE_NAME_FIELD = '路线名称'
export const COVERAGE_FIELD = '覆盖区段'
export const WITHDRAWN_STATUS = '已撤回'
export const CONFIRMED_STATUS = '已确认'
export const PENDING_STATUS = '待确认'

/** 路线「覆盖区段」字段按逗号/顿号/分号/空白拆成区段编号清单。 */
export function parseCoverage(coverage: string): string[] {
  return coverage
    .split(/[,，、;；\s]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

/** 按区段编号精确匹配，绝不靠桩号推断——南北段桩号相同也不会串段。 */
export function matchCoveredSegments(coverage: string, segments: EntryRow[]): EntryRow[] {
  const wanted = new Set(parseCoverage(coverage))
  return segments.filter((segment) => wanted.has(String(segment[SEGMENT_NO_FIELD] ?? '')))
}

/** 找出与给定区段起止桩号完全相同、但编号不同的其它区段。 */
export function findSameStakeSegments(target: EntryRow, segments: EntryRow[]): EntryRow[] {
  const start = String(target[START_STAKE_FIELD] ?? '')
  const end = String(target[END_STAKE_FIELD] ?? '')
  const targetNo = String(target[SEGMENT_NO_FIELD] ?? '')
  return segments.filter((segment) => {
    if (String(segment[SEGMENT_NO_FIELD] ?? '') === targetNo) return false
    return String(segment[START_STAKE_FIELD] ?? '') === start
      && String(segment[END_STAKE_FIELD] ?? '') === end
  })
}

/** 解析路线覆盖的全部区段，并附带同桩号其它区段提示。 */
export function resolveRouteCoverage(route: EntryRow, segments: EntryRow[]): {
  coveredSegmentNos: string[]
  coveredSegments: EntryRow[]
  sameStakeSegments: EntryRow[]
} {
  const coveredSegmentNos = parseCoverage(String(route[COVERAGE_FIELD] ?? ''))
  const coveredSegments = matchCoveredSegments(
    String(route[COVERAGE_FIELD] ?? ''),
    segments,
  )
  const sameStake = new Map<number, EntryRow>()
  for (const covered of coveredSegments) {
    for (const other of findSameStakeSegments(covered, segments)) {
      sameStake.set(Number(other.id), other)
    }
  }
  return {
    coveredSegmentNos,
    coveredSegments,
    sameStakeSegments: [...sameStake.values()],
  }
}

/** 只有未撤回的路线才能继续发起区段核对。 */
export function canCheckRoute(route: EntryRow): boolean {
  return String(route.status) !== WITHDRAWN_STATUS
}

/** 汇总一条路线实际覆盖的区段与桩号范围，用于受理回执展示。 */
export function describeCoverage(coveredSegments: EntryRow[]): string {
  return coveredSegments
    .map((segment) => {
      const no = String(segment[SEGMENT_NO_FIELD] ?? '')
      const start = String(segment[START_STAKE_FIELD] ?? '')
      const end = String(segment[END_STAKE_FIELD] ?? '')
      return `${no}（${start} ~ ${end}）`
    })
    .join('、')
}
