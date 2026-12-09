// 虚拟滚动窗口计算：与 DOM 解耦的纯逻辑，node 环境下单测直接覆盖。
// 业务验收要求：任何时刻实际挂载的路线记录不超过 80 行。
export const ROW_HEIGHT = 46
export const MAX_MOUNTED_ROWS = 80
export const OVERSCAN = 12
const DEFAULT_VIEWPORT_HEIGHT = 480

export type VirtualWindow = {
  /** 第一条渲染行在完整结果中的下标 */
  startIndex: number
  /** 最后一条渲染行的下标（不含） */
  endIndex: number
  /** 顶部占位高度，撑起滚动条位置 */
  topPadding: number
  /** 底部占位高度 */
  bottomPadding: number
  /** 当前窗口实际挂载行数（永远不超过 MAX_MOUNTED_ROWS） */
  mountedCount: number
}

export type VirtualWindowInput = {
  total: number
  scrollTop: number
  viewportHeight?: number
  rowHeight?: number
}

export function computeVirtualWindow({
  total,
  scrollTop,
  viewportHeight = DEFAULT_VIEWPORT_HEIGHT,
  rowHeight = ROW_HEIGHT,
}: VirtualWindowInput): VirtualWindow {
  if (total <= 0) {
    return { startIndex: 0, endIndex: 0, topPadding: 0, bottomPadding: 0, mountedCount: 0 }
  }
  const safeScrollTop = Math.max(0, scrollTop)
  const firstVisible = Math.floor(safeScrollTop / rowHeight)
  const visibleCount = Math.ceil(viewportHeight / rowHeight)
  // 可视行数 + 上下缓冲，再用硬上限截断，保证挂载行数不超过 80。
  const windowSize = Math.min(MAX_MOUNTED_ROWS, visibleCount + OVERSCAN * 2)

  let startIndex = Math.max(0, firstVisible - OVERSCAN)
  let endIndex = Math.min(total, startIndex + windowSize)
  // 触底时把窗口整体向前平移，保证尾项可挂载、可定位。
  if (endIndex - startIndex < windowSize) {
    startIndex = Math.max(0, endIndex - windowSize)
  }
  startIndex = Math.min(startIndex, Math.max(0, total - (endIndex - startIndex)))

  const topPadding = startIndex * rowHeight
  const bottomPadding = (total - endIndex) * rowHeight
  return {
    startIndex,
    endIndex,
    topPadding,
    bottomPadding,
    mountedCount: endIndex - startIndex,
  }
}

/** 跳到指定下标时应设置的 scrollTop，使该行落在视口靠上位置。 */
export function scrollTopForIndex(
  index: number,
  total: number,
  viewportHeight: number,
  rowHeight = ROW_HEIGHT,
): number {
  const safeIndex = Math.min(Math.max(0, index), Math.max(0, total - 1))
  const maxScrollTop = Math.max(0, total * rowHeight - viewportHeight)
  return Math.min(safeIndex * rowHeight, maxScrollTop)
}
