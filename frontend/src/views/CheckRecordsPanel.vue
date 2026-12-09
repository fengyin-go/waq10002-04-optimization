<template>
  <section class="check-panel" data-testid="check-records-panel">
    <header class="check-head">
      <div>
        <h3>{{ title }}</h3>
        <p class="page-desc">区段上实际受理的路线编号与覆盖范围都可在此追溯，冲突留痕同样保留。</p>
      </div>
      <button class="btn ghost" type="button" data-testid="records-back" @click="emit('back')">
        返回列表
      </button>
    </header>

    <table class="data-table" data-testid="check-records-table">
      <thead>
        <tr>
          <th>受理序号</th>
          <th>区段编号</th>
          <th>起止桩号</th>
          <th>受理路线编号</th>
          <th>路线名称</th>
          <th>实际覆盖范围</th>
          <th>受理结果</th>
          <th>受理时刻</th>
          <th>说明</th>
          <th>找回路线</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="record in records"
          :key="record.id"
          :data-testid="`check-record-${record.id}`"
          :data-outcome="record.outcome"
        >
          <td>{{ record.id }}</td>
          <td data-testid="record-segment-no">{{ record.segmentNo }}</td>
          <td>{{ record.startStake }} ~ {{ record.endStake }}</td>
          <td data-testid="record-route-code">{{ record.routeCode }}</td>
          <td>{{ record.routeName }}</td>
          <td data-testid="record-coverage">{{ record.coveredSegmentNos.join('、') }}</td>
          <td :data-testid="`record-outcome-${record.id}`">{{ record.outcome }}</td>
          <td>{{ formatTime(record.createdAt) }}</td>
          <td>{{ record.note }}</td>
          <td>
            <button
              class="link"
              type="button"
              :data-testid="`find-route-${record.routeId}`"
              @click="emit('find-route', record.routeId)"
            >
              找回原路线
            </button>
          </td>
        </tr>
        <tr v-if="!records.length">
          <td colspan="10" class="empty-state">暂无区段核对受理记录</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<script setup lang="ts">
import type { CheckRecord } from '@/data/types'

defineProps<{ records: CheckRecord[]; title: string }>()
const emit = defineEmits<{
  (event: 'back'): void
  (event: 'find-route', routeId: number): void
}>()

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}
</script>
