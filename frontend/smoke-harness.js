// 无头浏览器冒烟页脚本：在真实 DOM 下验证虚拟挂载上限与区段核对完整链路。
import { createApp, h, nextTick } from 'vue'
import VirtualTable from '@/views/VirtualTable.vue'
import { listEntries, runAction } from '@/api/local-service'
import {
  confirmSegmentCheck,
  findRouteByCode,
  listCheckRecordsByRoute,
  listCheckRecordsBySegment,
  resolveRouteCheck,
} from '@/api/segment-check-service'
import { computeVirtualWindow, scrollTopForIndex, MAX_MOUNTED_ROWS } from '@/views/virtual-window'
import { resetCheckRecords } from '@/data/check-store'
import { MODULES } from '@/data/modules'
import { resetRows } from '@/data/local-store'

const results = []
function check(name, cond, detail = '') {
  results.push({ name, ok: Boolean(cond), detail: String(detail) })
}
const tick = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms))

async function run() {
  try {
    localStorage.clear()
    sessionStorage.clear()
    MODULES.forEach((m) => resetRows(m.key))
    resetCheckRecords()

    // 1. 基准数据与筛选
    const north = listEntries('patrol', { 路线名称: '北段' })
    check('北段筛选总数 4000', north.total === 4000, north.total)
    check('结果集 4000 条', north.items.length === 4000, north.items.length)
    const last = north.items[north.items.length - 1]
    check('最后一条是 PATR-4000', last['登记编号'] === 'PATR-4000', last['登记编号'])
    check('PATR-4000 仍可办理', last.status === '待确认', last.status)

    // 2. 虚拟窗口纯逻辑上限
    for (const top of [0, 4600, 92000, 183520]) {
      const win = computeVirtualWindow({ total: 4000, scrollTop: top, viewportHeight: 480 })
      check(`窗口@${top} 挂载<=80`, win.mountedCount <= MAX_MOUNTED_ROWS, win.mountedCount)
    }

    // 3. 真实 DOM 挂载行数
    let tableRef
    const app = createApp({
      setup() {
        return () =>
          h(VirtualTable, {
            ref: (el) => {
              tableRef = el
            },
            tableId: 'smoke',
            rows: north.items,
            columns: ['路线名称', '覆盖区段', '巡检频次'],
            actions: ['区段核对'],
            emptyText: '空',
          })
      },
    })
    app.mount('#app')
    await tick(200)
    const mountedRows = document.querySelectorAll('#app tbody tr[data-testid^="row-"]').length
    check('真实 DOM 挂载 <=80 行', mountedRows <= 80, mountedRows)
    check('真实 DOM 挂载 >0 行', mountedRows > 0, mountedRows)

    // 4. 跳到尾项后最后一条记录真实挂载
    const viewportEl = document.querySelector('[data-testid="virtual-viewport-smoke"]')
    check('视口元素存在', Boolean(viewportEl), 'viewport')
    check(
      '视口可滚动（scrollHeight > clientHeight）',
      viewportEl && viewportEl.scrollHeight > viewportEl.clientHeight,
      viewportEl ? `${viewportEl.scrollHeight} vs ${viewportEl.clientHeight}` : 'no-el',
    )
    tableRef.scrollToIndex(north.items.length - 1)
    await tick(200)
    check(
      '程序化滚动已生效',
      viewportEl && viewportEl.scrollTop > 1000,
      viewportEl ? viewportEl.scrollTop : 'no-el',
    )
    const mountedIds = [...document.querySelectorAll('#app tbody tr[data-testid^="row-"]')].map(
      (el) => el.dataset.testid,
    )
    check('跳尾项后 row-4000 已挂载', mountedIds.includes('row-4000'), mountedIds.join('|'))
    check('跳尾项后挂载仍 <=80', mountedIds.length <= 80, mountedIds.length)

    // 5. 区段确认：只确认北段，南段保持待确认
    const route = findRouteByCode('PATR-4000')
    check('路线覆盖 SEGM-N020', route['覆盖区段'] === 'SEGM-N020', route['覆盖区段'])
    const confirm = confirmSegmentCheck(Number(route.id), 'SEGM-N020')
    check('北段确认受理成功', confirm.ok === true, confirm.message)
    check(
      '受理记录含路线编号与覆盖范围',
      confirm.record
        && confirm.record.routeCode === 'PATR-4000'
        && confirm.record.coveredSegmentNos.join(',') === 'SEGM-N020',
      JSON.stringify(confirm.record),
    )
    const segRows = JSON.parse(localStorage.getItem('pipeline-patrol:entries'))
    const n020 = segRows.segment.find((s) => s['区段编号'] === 'SEGM-N020')
    const s020 = segRows.segment.find((s) => s['区段编号'] === 'SEGM-S020')
    check('北段已确认', n020.status === '已确认', n020.status)
    check('同桩号南段仍待确认', s020.status === '待确认', s020.status)
    const segRecords = listCheckRecordsBySegment('SEGM-N020')
    check(
      '区段可查受理路线编号',
      segRecords.length === 1 && segRecords[0].routeCode === 'PATR-4000',
      segRecords.length,
    )

    // 6. 撤回与确认相遇：先撤回后确认
    const target = findRouteByCode('PATR-3999')
    runAction('patrol', Number(target.id), '撤回记录')
    const blocked = confirmSegmentCheck(Number(target.id), 'SEGM-N019')
    check(
      '撤回后确认被拦截并留痕',
      blocked.ok === false && blocked.record.outcome === '待确认冲突',
      blocked.message,
    )
    const afterConflict = JSON.parse(localStorage.getItem('pipeline-patrol:entries'))
    const n019 = afterConflict.segment.find((s) => s['区段编号'] === 'SEGM-N019')
    check('冲突后区段保持待确认', n019.status === '待确认', n019.status)
    const routeRecords = listCheckRecordsByRoute(Number(target.id))
    check(
      '冲突留痕可按路线找回',
      routeRecords.length === 1 && routeRecords[0].outcome === '待确认冲突',
      routeRecords.length,
    )
    check('冲突后仍可按编号找回原路线', findRouteByCode('PATR-3999') !== null, 'found')
    const detail = resolveRouteCheck(Number(target.id))
    check(
      '面板仍能解析撤回路线的覆盖范围',
      detail.coveredSegmentNos.includes('SEGM-N019'),
      detail.coveredSegmentNos.join(','),
    )

    // 7. 先办成再撤回：结果保留
    const before = listCheckRecordsBySegment('SEGM-N020').length
    runAction('patrol', Number(route.id), '撤回记录')
    check(
      '办成后撤回不影响受理记录',
      listCheckRecordsBySegment('SEGM-N020').length === before,
      before,
    )
    const n020Again = JSON.parse(localStorage.getItem('pipeline-patrol:entries'))
      .segment.find((s) => s['区段编号'] === 'SEGM-N020')
    check('办成后撤回区段仍已确认', n020Again.status === '已确认', n020Again.status)

    // 8. 尾项滚动位置计算在窗口内
    const top = scrollTopForIndex(3999, 4000, 480)
    const win = computeVirtualWindow({ total: 4000, scrollTop: top, viewportHeight: 480 })
    check(
      '尾项下标落在挂载窗口',
      win.startIndex <= 3999 && win.endIndex === 4000,
      `${win.startIndex}-${win.endIndex}`,
    )

    app.unmount()
  } catch (error) {
    results.push({
      name: 'harness-exception',
      ok: false,
      detail: error && error.stack ? error.stack : String(error),
    })
  }

  const passed = results.every((r) => r.ok)
  document.getElementById('out').textContent = JSON.stringify(results, null, 2)
  document.title = passed ? 'SMOKE-PASS' : 'SMOKE-FAIL'
  await nextTick()
}

void run()
