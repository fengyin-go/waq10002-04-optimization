<template>
  <section class="check-panel" data-testid="segment-check-panel">
    <header class="check-head">
      <div>
        <h3>管线区段办理确认</h3>
        <p class="page-desc">核对本次选中路线实际覆盖的区段；同桩号但未覆盖的区段不会被联动确认。</p>
      </div>
      <button class="btn ghost" type="button" data-testid="check-back" @click="emit('back')">
        返回巡检路线列表
      </button>
    </header>

    <article class="check-route">
      <dl class="dag-detail">
        <dt>路线编号</dt>
        <dd data-testid="check-route-code">{{ detail.routeCode }}</dd>
        <dt>路线名称</dt>
        <dd>{{ detail.routeName }}</dd>
        <dt>当前状态</dt>
        <dd data-testid="check-route-status">{{ detail.route.status }}</dd>
        <dt>覆盖区段（登记原文）</dt>
        <dd data-testid="check-coverage">{{ detail.coverage || '—' }}</dd>
      </dl>
    </article>

    <h4 class="check-subtitle">本次覆盖的区段</h4>
    <table class="data-table" data-testid="covered-segment-table">
      <thead>
        <tr>
          <th>区段编号</th>
          <th>起点桩号</th>
          <th>终点桩号</th>
          <th>当前状态</th>
          <th>办理</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="segment in detail.coveredSegments" :key="String(segment.id)">
          <td data-testid="covered-segment-no">{{ segment['区段编号'] }}</td>
          <td>{{ segment['起点桩号'] }}</td>
          <td>{{ segment['终点桩号'] }}</td>
          <td :data-testid="`segment-status-${segment['区段编号']}`">{{ segment.status }}</td>
          <td>
            <button
              class="btn primary"
              type="button"
              :data-testid="`confirm-segment-${segment['区段编号']}`"
              @click="emit('confirm', String(segment['区段编号']))"
            >
              办理确认
            </button>
          </td>
        </tr>
        <tr v-if="!detail.coveredSegments.length">
          <td colspan="5" class="empty-state">路线登记的覆盖区段没有匹配到管线区段，无法办理</td>
        </tr>
      </tbody>
    </table>

    <template v-if="detail.sameStakeSegments.length">
      <h4 class="check-subtitle warning">同桩号但本路线不覆盖的区段（保持各自状态，不联动确认）</h4>
      <table class="data-table" data-testid="same-stake-table">
        <thead>
          <tr>
            <th>区段编号</th>
            <th>起点桩号</th>
            <th>终点桩号</th>
            <th>当前状态</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="segment in detail.sameStakeSegments" :key="String(segment.id)">
            <td data-testid="same-stake-segment-no">{{ segment['区段编号'] }}</td>
            <td>{{ segment['起点桩号'] }}</td>
            <td>{{ segment['终点桩号'] }}</td>
            <td :data-testid="`same-stake-status-${segment['区段编号']}`">{{ segment.status }}</td>
          </tr>
        </tbody>
      </table>
    </template>
  </section>
</template>

<script setup lang="ts">
import type { RouteCheckDetail } from '@/data/types'

defineProps<{ detail: RouteCheckDetail }>()
const emit = defineEmits<{
  (event: 'back'): void
  (event: 'confirm', segmentNo: string): void
}>()
</script>
