/** 工作台的记录、分页结果与操作回执。 */

export type EntryRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  [field: string]: string | number | boolean
}

export type ModuleMeta = {
  key: string
  name: string
  entity: string
  desc: string
  fields: string[]
  statuses: string[]
  actions: string[]
  actionTargets: Record<string, string>
  hold?: { action: string; source: string; match_field: string; source_status: string; message: string } | null
  metrics: string[]
}

export type PageResult = {
  items: EntryRow[]
  total: number
  page: number
  size: number
}

export type ActionResult = {
  ok: boolean
  message: string
}

export type OverviewResult = {
  cards: { label: string; value: number }[]
  modules: { name: string; created: number; pending: number; abnormal: number }[]
}

/** 管线区段核对的受理记录：区段确认与路线撤回相遇后仍可凭此追溯。 */
export type CheckRecord = {
  id: number
  /** 本次核对的目标管线区段编号 */
  segmentNo: string
  /** 发起核对时选中的巡检路线 id */
  routeId: number
  /** 巡检路线登记编号，如 PATR-4000 */
  routeCode: string
  /** 巡检路线名称 */
  routeName: string
  /** 路线登记的覆盖区段（区段编号列表原文） */
  coverage: string
  /** 实际解析出的覆盖区段编号 */
  coveredSegmentNos: string[]
  /** 受理时刻 ISO 字符串 */
  createdAt: string
  /** 已受理：区段已确认；待确认冲突：路线已撤回、区段保持待确认 */
  outcome: '已受理' | '待确认冲突'
  /** 受理时路线状态，用于还原冲突现场 */
  routeStatus: string
  /** 受理时区段的起止桩号 */
  startStake: string
  endStake: string
  /** 核对结论说明 */
  note: string
}

/** 路线解析出的区段核对视图信息。 */
export type RouteCheckDetail = {
  route: EntryRow
  routeCode: string
  routeName: string
  coverage: string
  coveredSegmentNos: string[]
  coveredSegments: EntryRow[]
  /** 与覆盖区段起止桩号相同、但编号不同的其它区段（如南段对应北段） */
  sameStakeSegments: EntryRow[]
  withdrawable: boolean
}
