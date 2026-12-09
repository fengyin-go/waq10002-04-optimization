<template>
  <div
    ref="viewportRef"
    class="table-scroll virtual-viewport"
    :data-testid="`virtual-viewport-${tableId}`"
    @scroll="handleScroll"
  >
    <table class="data-table virtual-table">
      <thead>
        <tr>
          <th v-for="column in columns" :key="column">{{ column }}</th>
          <th>当前状态</th>
          <th>可执行动作</th>
        </tr>
      </thead>
      <tbody :data-testid="`virtual-tbody-${tableId}`">
        <tr
          v-if="virtualWindow.topPadding > 0"
          class="virtual-spacer"
          :style="{ height: `${virtualWindow.topPadding}px` }"
          aria-hidden="true"
        >
          <td :colspan="columns.length + 2" />
        </tr>
        <tr
          v-for="row in visibleRows"
          :key="String(row.id)"
          :data-testid="`row-${row.id}`"
          :data-status="String(row.status)"
          :class="{ 'row-selected': selectedId !== null && Number(row.id) === Number(selectedId) }"
        >
          <td v-for="column in columns" :key="column">{{ row[column] ?? '—' }}</td>
          <td>{{ row.status }}</td>
          <td class="row-actions">
            <button
              v-for="action in actions"
              :key="action"
              class="link"
              type="button"
              :data-testid="`action-${row.id}-${action}`"
              @click="emit('action', action, row)"
            >
              {{ action }}
            </button>
          </td>
        </tr>
        <tr
          v-if="virtualWindow.bottomPadding > 0"
          class="virtual-spacer"
          :style="{ height: `${virtualWindow.bottomPadding}px` }"
          aria-hidden="true"
        >
          <td :colspan="columns.length + 2" />
        </tr>
        <tr v-if="!rows.length">
          <td :colspan="columns.length + 2" class="empty-state">{{ emptyText }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type { EntryRow } from '@/data/types'
import {
  MAX_MOUNTED_ROWS,
  ROW_HEIGHT,
  computeVirtualWindow,
  scrollTopForIndex,
} from './virtual-window'

const props = withDefaults(
  defineProps<{
    tableId: string
    rows: EntryRow[]
    columns: string[]
    actions: string[]
    emptyText: string
    selectedId?: number | null
  }>(),
  { selectedId: null },
)

const emit = defineEmits<{
  (event: 'action', action: string, row: EntryRow): void
  (event: 'scroll-change', scrollTop: number): void
  (event: 'window-change', payload: { mountedCount: number; startIndex: number; endIndex: number }): void
}>()

const viewportRef = ref<HTMLElement | null>(null)
const scrollTop = ref(0)
const viewportHeight = ref(480)
let observer: ResizeObserver | null = null

const virtualWindow = computed(() =>
  computeVirtualWindow({
    total: props.rows.length,
    scrollTop: scrollTop.value,
    viewportHeight: viewportHeight.value,
    rowHeight: ROW_HEIGHT,
  }),
)

const visibleRows = computed(() =>
  props.rows.slice(virtualWindow.value.startIndex, virtualWindow.value.endIndex),
)

function handleScroll(event: Event) {
  const next = (event.target as HTMLElement).scrollTop
  scrollTop.value = next
  emit('scroll-change', next)
}

watch(
  virtualWindow,
  (value) => {
    emit('window-change', {
      mountedCount: value.mountedCount,
      startIndex: value.startIndex,
      endIndex: value.endIndex,
    })
  },
  { immediate: true },
)

function setScrollTop(value: number) {
  const safe = Math.max(0, value)
  scrollTop.value = safe
  if (viewportRef.value) {
    viewportRef.value.scrollTop = safe
  }
}

/** 按完整结果下标定位（首项/尾项/按编号查找都走这里）。 */
function scrollToIndex(index: number) {
  setScrollTop(scrollTopForIndex(index, props.rows.length, viewportHeight.value, ROW_HEIGHT))
}

function scrollToRowId(id: number): boolean {
  const index = props.rows.findIndex((row) => Number(row.id) === Number(id))
  if (index < 0) return false
  scrollToIndex(index)
  return true
}

function restoreScroll(value: number) {
  setScrollTop(value)
}

function resetToTop() {
  setScrollTop(0)
}

function getScrollTop(): number {
  return viewportRef.value?.scrollTop ?? scrollTop.value
}

defineExpose({
  scrollToIndex,
  scrollToRowId,
  restoreScroll,
  resetToTop,
  getScrollTop,
  mountedMax: MAX_MOUNTED_ROWS,
})

onMounted(() => {
  if (viewportRef.value && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver((entries) => {
      const height = entries[0]?.contentRect.height
      if (height && height > 0) viewportHeight.value = height
    })
    observer.observe(viewportRef.value)
  }
})

onBeforeUnmount(() => observer?.disconnect())

// 数据刷新（重新查询/办理后返回）后，若当前窗口超出新结果范围则夹到合法位置，避免空白。
watch(
  () => props.rows.length,
  (length) => {
    if (length === 0) {
      scrollTop.value = 0
      return
    }
    const maxScroll = Math.max(0, length * ROW_HEIGHT - viewportHeight.value)
    if (scrollTop.value > maxScroll) setScrollTop(maxScroll)
  },
)
</script>

<style scoped>
/* 组件自足的高度约束：即使宿主没加载全局样式，视口仍然可滚动、窗口计算仍成立。 */
.virtual-viewport {
  max-height: 520px;
  overflow-y: auto;
}
.virtual-table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
}
.virtual-table :deep(tbody tr:not(.virtual-spacer)) {
  height: 46px;
}
.virtual-table :deep(tbody tr:not(.virtual-spacer) td) {
  height: 46px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 220px;
}
.virtual-spacer td {
  padding: 0;
  border: 0;
}
:deep(tr.row-selected) td {
  background: #e8f1ea;
}
</style>
