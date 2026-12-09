<template>
  <section class="page" :data-module="meta.key">
    <!-- 区段核对办理面板 -->
    <SegmentCheckPanel
      v-if="viewMode === 'check' && checkDetail"
      :detail="checkDetail"
      @back="backToList"
      @confirm="handleConfirmSegment"
    />

    <!-- 受理记录面板：区段视角 / 路线视角共用 -->
    <CheckRecordsPanel
      v-else-if="viewMode === 'records'"
      :records="recordRows"
      :title="recordsTitle"
      @back="backToList"
      @find-route="handleFindRoute"
    />

    <template v-else>
      <header class="page-head">
        <div>
          <h2>{{ meta.name }}</h2>
          <p class="page-desc">{{ meta.desc }}</p>
        </div>
        <div class="page-actions">
          <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">
            登记{{ meta.entity }}
          </button>
          <button class="btn" data-testid="export" type="button" @click="exportRows">
            导出{{ meta.name }}清单
          </button>
        </div>
      </header>

      <div class="stat-row">
        <article v-for="item in stats" :key="item.label" class="stat-card">
          <span class="stat-label">{{ item.label }}</span>
          <strong class="stat-value">{{ item.value }}</strong>
        </article>
      </div>

      <p class="status-legend">
        <span v-for="item in statusSummary" :key="item.status" class="legend-item">
          {{ item.status }}：{{ item.count }}
        </span>
      </p>

      <form class="filter-bar" @submit.prevent="handleQuery">
        <label v-for="field in filterFields" :key="field" class="filter-item">
          <span>{{ field }}</span>
          <input v-model="filters[field]" :data-testid="`filter-${field}`" :placeholder="`按${field}检索`" />
        </label>
        <button class="btn" data-testid="query" type="submit">查询</button>
        <button class="btn ghost" data-testid="reset" type="button" @click="resetFilters">重置条件</button>
      </form>

      <!-- 巡检路线：大列表定位工具条 -->
      <div v-if="isPatrol" class="virtual-toolbar">
        <button class="btn" type="button" data-testid="jump-first" @click="jumpFirst">跳到首项</button>
        <button class="btn" type="button" data-testid="jump-last" @click="jumpLast">跳到尾项</button>
        <label class="locate-box">
          <span>按路线编号定位</span>
          <input v-model="locateCode" data-testid="locate-code" placeholder="如 PATR-4000" />
        </label>
        <button class="btn" type="button" data-testid="locate-submit" @click="locateByCode">定位路线</button>
        <span v-if="locateMessage" class="locate-message" data-testid="locate-message">{{ locateMessage }}</span>
      </div>

      <VirtualTable
        ref="tableRef"
        :table-id="meta.key"
        :rows="rows"
        :columns="meta.fields"
        :actions="rowActions"
        :empty-text="`暂无${meta.name}数据，可先登记${meta.entity}`"
        :selected-id="selectedId"
        @action="runRowAction"
        @scroll-change="persistState"
        @window-change="handleWindowChange"
      />

      <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal">
        <form class="modal" @submit.prevent="submitCreate">
          <h3>登记{{ meta.entity }}</h3>
          <label v-for="field in meta.fields" :key="field" class="create-field">
            <span>{{ field }}</span>
            <input v-model="createValues[field]" :data-testid="`create-${field}`" :required="meta.fields.slice(0, 3).includes(field)" />
          </label>
          <div class="page-actions">
            <button class="btn" type="button" @click="showCreate = false">取消</button>
            <button class="btn primary" data-testid="submit-create" type="submit" :disabled="creating">
              {{ creating ? '提交中…' : '确认登记' }}
            </button>
          </div>
        </form>
      </div>

      <footer class="page-foot">
        <span data-testid="total-count">共 {{ total }} 条{{ meta.name }}记录</span>
        <span data-testid="mounted-count">当前挂载 {{ mountedCount }} 行（上限 80 行）</span>
        <span v-if="errorMessage" class="error-text" data-testid="error-message">{{ errorMessage }}</span>
      </footer>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import {
  createEntry,
  downloadEntries,
  filterRows,
  listEntries,
  moduleMeta,
  runAction as applyAction,
} from '@/api/local-service'
import { listRows } from '@/data/local-store'
import {
  confirmSegmentCheck,
  findRouteByCode,
  listCheckRecordsByRoute,
  listCheckRecordsBySegment,
  resolveRouteCheck,
} from '@/api/segment-check-service'
import type { CheckRecord, EntryRow, RouteCheckDetail } from '@/data/types'
import { loadListViewState, saveListViewState } from '@/views/list-view-state'
import CheckRecordsPanel from '@/views/CheckRecordsPanel.vue'
import SegmentCheckPanel from '@/views/SegmentCheckPanel.vue'
import VirtualTable from '@/views/VirtualTable.vue'

const props = defineProps<{ moduleKey: string }>()
const meta = moduleMeta(props.moduleKey)
const isPatrol = meta.key === 'patrol'
const isSegment = meta.key === 'segment'

const rows = ref<EntryRow[]>([])
const total = ref(0)
const mountedCount = ref(0)
// 状态统计必须基于完整筛选结果而不是虚拟窗口内的几十行。
const statusCounts = ref<Record<string, number>>({})
const errorMessage = ref('')
const filters = ref<Record<string, string>>({})
const filterFields = meta.fields.slice(0, 3)
const showCreate = ref(false)
const creating = ref(false)
const createValues = ref<Record<string, string>>({})
const tableRef = ref<InstanceType<typeof VirtualTable> | null>(null)
const selectedId = ref<number | null>(null)

// 区段核对 / 受理记录面板状态
const viewMode = ref<'list' | 'check' | 'records'>('list')
const checkDetail = ref<RouteCheckDetail | null>(null)
const recordRows = ref<CheckRecord[]>([])
const recordsTitle = ref('区段核对受理记录')
const locateCode = ref('')
const locateMessage = ref('')

// 巡检路线在通用动作外追加核对入口；管线区段追加受理记录入口。
const rowActions = computed<string[]>(() => {
  if (isPatrol) return [...meta.actions, '区段核对', '核对结果']
  if (isSegment) return [...meta.actions, '受理记录']
  return meta.actions
})

function countByStatus(matched: EntryRow[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const status of meta.statuses) counts[status] = 0
  for (const row of matched) {
    const key = String(row.status)
    counts[key] = (counts[key] ?? 0) + 1
  }
  return counts
}

const stats = computed(() => [
  { label: meta.metrics[0], value: total.value },
  { label: meta.metrics[1], value: statusCounts.value[meta.statuses[1]] ?? 0 },
  {
    label: meta.metrics[2],
    value:
      statusCounts.value[
        meta.statuses.includes('已确认') ? '已确认' : meta.statuses[meta.statuses.length - 1]
      ] ?? 0,
  },
])
const statusSummary = computed(() =>
  meta.statuses.map((status) => ({
    status,
    count: statusCounts.value[status] ?? 0,
  })),
)

function persistState() {
  saveListViewState(meta.key, {
    filters: { ...filters.value },
    selectedId: selectedId.value,
    scrollTop: tableRef.value?.getScrollTop() ?? 0,
  })
}

function handleWindowChange(payload: { mountedCount: number }) {
  mountedCount.value = payload.mountedCount
}

function resetFilters() {
  filters.value = {}
  selectedId.value = null
  tableRef.value?.resetToTop()
  persistState()
  void reload()
}

/** 主动查询：新结果集回到顶部，再按新条件拉取并持久化视图状态。 */
function handleQuery() {
  tableRef.value?.resetToTop()
  selectedId.value = null
  persistState()
  void reload()
}

async function exportRows() {
  errorMessage.value = ''
  try {
    await downloadEntries(meta.key, filters.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导出失败'
  }
}

function openCreate() {
  createValues.value = Object.fromEntries(meta.fields.map((field) => [field, '']))
  errorMessage.value = ''
  showCreate.value = true
}

async function submitCreate() {
  creating.value = true
  errorMessage.value = ''
  try {
    const result = await createEntry(meta.key, createValues.value)
    if (!result.ok) throw new Error(result.message)
    showCreate.value = false
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登记失败'
  } finally {
    creating.value = false
  }
}

async function runRowAction(action: string, row: EntryRow) {
  errorMessage.value = ''
  selectedId.value = Number(row.id)
  persistState()

  if (isPatrol && action === '区段核对') {
    openCheckPanel(Number(row.id))
    return
  }
  if (isPatrol && action === '核对结果') {
    openRouteRecords(Number(row.id))
    return
  }
  if (isSegment && action === '受理记录') {
    openSegmentRecords(row)
    return
  }

  try {
    const result = await applyAction(meta.key, Number(row.id), action)
    if (!result.ok) throw new Error(result.message)
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '操作失败'
  }
}

function openCheckPanel(routeId: number) {
  const detail = resolveRouteCheck(routeId)
  if (!detail) {
    errorMessage.value = `没有找到编号为 ${routeId} 的巡检路线`
    return
  }
  checkDetail.value = detail
  viewMode.value = 'check'
}

function handleConfirmSegment(segmentNo: string) {
  if (!checkDetail.value) return
  const result = confirmSegmentCheck(Number(checkDetail.value.route.id), segmentNo)
  errorMessage.value = result.ok ? '' : result.message
  // 无论受理成功还是冲突留痕，都刷新面板数据，让区段状态与记录保持最新。
  checkDetail.value = resolveRouteCheck(Number(checkDetail.value.route.id))
  if (result.ok) {
    void reload()
  }
}

function openRouteRecords(routeId: number) {
  recordRows.value = listCheckRecordsByRoute(routeId)
  recordsTitle.value = `巡检路线受理记录（路线 id：${routeId}）`
  viewMode.value = 'records'
}

function openSegmentRecords(row: EntryRow) {
  const segmentNo = String(row['区段编号'] ?? '')
  recordRows.value = listCheckRecordsBySegment(segmentNo)
  recordsTitle.value = `区段 ${segmentNo} 受理记录`
  viewMode.value = 'records'
}

/** 从受理记录里找回原路线：回到列表、恢复原筛选并滚动定位到该路线。 */
function handleFindRoute(routeId: number) {
  viewMode.value = 'list'
  const saved = loadListViewState(meta.key)
  const savedFilters = saved?.filters ?? {}
  void reload(savedFilters).then(() => {
    selectedId.value = saved?.selectedId ?? null
    const target = rows.value.find((row) => Number(row.id) === Number(routeId))
    if (target) {
      selectedId.value = Number(target.id)
      requestAnimationFrame(() => tableRef.value?.scrollToRowId(Number(target.id)))
      locateMessage.value = `已找回原路线：${target['登记编号']}`
    } else {
      locateMessage.value = `路线 id ${routeId} 不在当前筛选结果中，请调整查询条件`
    }
    persistState()
  })
}

/** 办理面板返回列表：恢复筛选、已选路线与原滚动位置。 */
function backToList() {
  viewMode.value = 'list'
  const saved = loadListViewState(meta.key)
  void reload(saved?.filters ?? {}).then(() => {
    const latest = loadListViewState(meta.key)
    if (latest) selectedId.value = latest.selectedId
    if (latest?.scrollTop) {
      requestAnimationFrame(() => tableRef.value?.restoreScroll(latest.scrollTop))
    }
  })
}

function jumpFirst() {
  if (!rows.value.length) return
  const first = rows.value[0]
  selectedId.value = Number(first.id)
  tableRef.value?.scrollToIndex(0)
  locateMessage.value = `已定位到首项：${first['登记编号']}`
  persistState()
}

function jumpLast() {
  if (!rows.value.length) return
  const last = rows.value[rows.value.length - 1]
  selectedId.value = Number(last.id)
  // 尾项必须能被挂载到，虚拟窗口触底时会整体前移而不是漏掉尾项。
  tableRef.value?.scrollToIndex(rows.value.length - 1)
  locateMessage.value = `已定位到最后一条匹配路线：${last['登记编号']}`
  persistState()
}

function locateByCode() {
  errorMessage.value = ''
  const keyword = locateCode.value.trim()
  if (!keyword) {
    locateMessage.value = '请输入路线登记编号'
    return
  }
  const target = findRouteByCode(keyword)
  if (!target) {
    locateMessage.value = `当前数据中没有编号为 ${keyword} 的巡检路线`
    return
  }
  const index = rows.value.findIndex((row) => Number(row.id) === Number(target.id))
  if (index < 0) {
    locateMessage.value = `路线 ${keyword} 不在当前筛选结果中，请调整查询条件`
    return
  }
  selectedId.value = Number(target.id)
  tableRef.value?.scrollToIndex(index)
  locateMessage.value = `已定位：${target['登记编号']}（结果第 ${index + 1} 条）`
  persistState()
}

let requestNumber = 0
async function reload(overrideFilters?: Record<string, string>) {
  const current = ++requestNumber
  errorMessage.value = ''
  const queryFilters = overrideFilters ?? filters.value
  if (overrideFilters) filters.value = { ...overrideFilters }
  try {
    const payload = await listEntries(meta.key, queryFilters)
    if (current !== requestNumber) return
    rows.value = payload.items
    total.value = payload.total
    // 全量筛选结果用于状态卡片，虚拟窗口只影响挂载，不影响统计口径。
    statusCounts.value = countByStatus(filterRows(listRows(meta.key), queryFilters))
  } catch (error) {
    if (current === requestNumber) errorMessage.value = error instanceof Error ? error.message : '业务列表读取失败'
  }
}

onMounted(() => {
  // 办理后返回原查询：恢复筛选、已选路线与滚动位置。
  const saved = loadListViewState(meta.key)
  if (saved) {
    filters.value = { ...saved.filters }
    selectedId.value = saved.selectedId
  }
  void reload().then(() => {
    if (saved?.scrollTop) {
      requestAnimationFrame(() => tableRef.value?.restoreScroll(saved.scrollTop))
    }
  })
})
</script>
