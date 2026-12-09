import { listRows, saveRows } from '@/data/local-store'
import { appendCheckRecord, listCheckRecords } from '@/data/check-store'
import type { ActionResult, CheckRecord, EntryRow, RouteCheckDetail } from '@/data/types'
import {
  CONFIRMED_STATUS,
  COVERAGE_FIELD,
  END_STAKE_FIELD,
  ROUTE_CODE_FIELD,
  ROUTE_NAME_FIELD,
  SEGMENT_NO_FIELD,
  START_STAKE_FIELD,
  WITHDRAWN_STATUS,
  canCheckRoute,
  describeCoverage,
  resolveRouteCoverage,
} from '@/domain/segment-check'

function findRoute(routeId: number): EntryRow | undefined {
  return listRows('patrol').find((row) => Number(row.id) === Number(routeId))
}

/** 打开核对面板前解析：路线覆盖哪些区段、哪些同桩号区段不应被联动。 */
export function resolveRouteCheck(routeId: number): RouteCheckDetail | null {
  const route = findRoute(routeId)
  if (!route) return null
  const segments = listRows('segment')
  const { coveredSegmentNos, coveredSegments, sameStakeSegments } = resolveRouteCoverage(route, segments)
  return {
    route,
    routeCode: String(route[ROUTE_CODE_FIELD] ?? ''),
    routeName: String(route[ROUTE_NAME_FIELD] ?? ''),
    coverage: String(route[COVERAGE_FIELD] ?? ''),
    coveredSegmentNos,
    coveredSegments,
    sameStakeSegments,
    withdrawable: canCheckRoute(route),
  }
}

function nextRecordId(): number {
  const records = listCheckRecords()
  return records.reduce((max, record) => Math.max(max, Number(record.id) || 0), 0) + 1
}

function buildRecord(
  route: EntryRow,
  segment: EntryRow,
  coveredSegmentNos: string[],
  outcome: CheckRecord['outcome'],
  note: string,
): CheckRecord {
  return {
    id: nextRecordId(),
    segmentNo: String(segment[SEGMENT_NO_FIELD] ?? ''),
    routeId: Number(route.id),
    routeCode: String(route[ROUTE_CODE_FIELD] ?? ''),
    routeName: String(route[ROUTE_NAME_FIELD] ?? ''),
    coverage: String(route[COVERAGE_FIELD] ?? ''),
    coveredSegmentNos: [...coveredSegmentNos],
    createdAt: new Date().toISOString(),
    outcome,
    routeStatus: String(route.status),
    startStake: String(segment[START_STAKE_FIELD] ?? ''),
    endStake: String(segment[END_STAKE_FIELD] ?? ''),
    note,
  }
}

/**
 * 管线区段办理确认。
 * - 路线只覆盖北段时，仅北段被确认；同桩号南段保持待确认。
 * - 另一标签页已撤回路线：受理仍留痕（待确认冲突），区段保持待确认，可凭记录找回原路线。
 * - 已办成的结果始终保留，后续撤回不影响已确认区段与受理记录。
 */
export function confirmSegmentCheck(routeId: number, segmentNo: string): ActionResult & { record?: CheckRecord } {
  const route = findRoute(routeId)
  if (!route) {
    return { ok: false, message: `没有找到编号为 ${routeId} 的巡检路线` }
  }
  const segments = listRows('segment')
  const segment = segments.find((row) => String(row[SEGMENT_NO_FIELD] ?? '') === segmentNo)
  if (!segment) {
    return { ok: false, message: `没有找到区段编号为 ${segmentNo} 的管线区段` }
  }
  const { coveredSegmentNos, coveredSegments } = resolveRouteCoverage(route, segments)
  if (!coveredSegments.some((row) => String(row[SEGMENT_NO_FIELD] ?? '') === segmentNo)) {
    return {
      ok: false,
      message: `路线 ${route[ROUTE_CODE_FIELD]} 不覆盖区段 ${segmentNo}，不能办理该段核对`,
    }
  }

  const coverageText = describeCoverage(coveredSegments)

  // 冲突时序：区段确认提交时路线已被另一标签页撤回。
  // 受理留痕但区段不动，值班员仍能通过记录找回原路线与本次确认结论。
  if (!canCheckRoute(route)) {
    const conflictRecord = appendCheckRecord(
      buildRecord(
        route,
        segment,
        coveredSegmentNos,
        '待确认冲突',
        `路线已撤回，区段 ${segmentNo} 保持待确认；本次申请覆盖范围：${coverageText}`,
      ),
    )
    return {
      ok: false,
      message: `路线 ${route[ROUTE_CODE_FIELD]} 已撤回，区段 ${segmentNo} 保持待确认，受理记录已保留`,
      record: conflictRecord,
    }
  }

  // 幂等：同一路线对同一区段重复确认不重复落单。
  const existing = listCheckRecords().find(
    (record) =>
      record.routeId === Number(route.id)
      && record.segmentNo === segmentNo
      && record.outcome === '已受理',
  )

  const nextSegments = [...segments]
  const segmentIndex = nextSegments.findIndex(
    (row) => String(row[SEGMENT_NO_FIELD] ?? '') === segmentNo,
  )
  const alreadyConfirmed = String(nextSegments[segmentIndex].status) === CONFIRMED_STATUS
  nextSegments[segmentIndex] = {
    ...nextSegments[segmentIndex],
    status: CONFIRMED_STATUS,
    pending: false,
  }
  saveRows('segment', nextSegments)

  const patrols = listRows('patrol')
  const routeIndex = patrols.findIndex((row) => Number(row.id) === Number(route.id))
  const nextPatrols = [...patrols]
  nextPatrols[routeIndex] = {
    ...nextPatrols[routeIndex],
    status: CONFIRMED_STATUS,
    pending: false,
    abnormal: false,
  }
  saveRows('patrol', nextPatrols)

  if (existing) {
    return {
      ok: true,
      message: `区段 ${segmentNo} 此前已由路线 ${route[ROUTE_CODE_FIELD]} 受理，覆盖范围：${coverageText}`,
      record: existing,
    }
  }

  const record = appendCheckRecord(
    buildRecord(
      route,
      segment,
      coveredSegmentNos,
      '已受理',
      `区段 ${segmentNo} 已确认，受理路线 ${route[ROUTE_CODE_FIELD]}，覆盖范围：${coverageText}`,
    ),
  )
  return {
    ok: true,
    message: alreadyConfirmed
      ? `区段 ${segmentNo} 已确认；受理路线 ${route[ROUTE_CODE_FIELD]}，覆盖范围：${coverageText}`
      : `区段 ${segmentNo} 已确认，实际受理路线 ${route[ROUTE_CODE_FIELD]}，覆盖范围：${coverageText}`,
    record,
  }
}

/** 在某条区段上查到全部受理记录（含冲突留痕），按受理时刻倒序。 */
export function listCheckRecordsBySegment(segmentNo: string): CheckRecord[] {
  return listCheckRecords()
    .filter((record) => record.segmentNo === segmentNo)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

/** 按路线查受理记录，撤回后值班员仍能找回这条路线的历次确认结论。 */
export function listCheckRecordsByRoute(routeId: number): CheckRecord[] {
  return listCheckRecords()
    .filter((record) => record.routeId === Number(routeId))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

/** 按路线登记编号定位路线（含已撤回、含列表最后一条），找不到返回 null。 */
export function findRouteByCode(routeCode: string): EntryRow | null {
  const keyword = routeCode.trim()
  if (!keyword) return null
  return (
    listRows('patrol').find((row) => String(row[ROUTE_CODE_FIELD] ?? '') === keyword) ?? null
  )
}
