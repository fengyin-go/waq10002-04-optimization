# 管线巡检台

巡检班组沿管线路线记录隐患点，按区段核对巡检完成状态。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue   全部模块共享工作台（虚拟列表 + 核对面板编排）
│   ├── src/views/VirtualTable.vue    虚拟滚动表格，任何时刻挂载不超过 80 行
│   ├── src/views/virtual-window.ts   虚拟窗口纯逻辑（可在 node 下单测）
│   ├── src/views/SegmentCheckPanel.vue   管线区段办理确认面板
│   ├── src/views/CheckRecordsPanel.vue   受理记录追溯面板
│   ├── src/views/list-view-state.ts  筛选/已选路线/滚动位置的持久化
│   ├── src/domain/segment-check.ts   区段覆盖解析与南北共桩号隔离规则
│   ├── src/api/segment-check-service.ts  区段确认、冲突留痕、受理记录查询
│   ├── src/api/local-service.ts      本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/                     模块元数据 / 8000 条基准数据 / 持久化
│   │   ├── benchmark-data.ts         8000 条路线（北段 4000 + 南段 4000）与成对区段
│   │   ├── local-store.ts            业务条目 localStorage（含跨标签页失效）
│   │   └── check-store.ts            区段核对受理记录独立存储
│   ├── smoke.html / smoke-harness.js 无头浏览器冒烟页（不进生产构建）
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

单元测试与无头浏览器冒烟（冒烟需本机有 Chromium，可用 `CHROME_BIN` 指定）：

```bash
cd frontend
npm test
npm run smoke
```

## 大列表性能与区段核对

### 基准数据

首次播种即包含 8000 条巡检路线（id 1..4000 为北段、4001..8000 为南段），以及 20 对
南北共桩号的管线区段：同一对起止桩号完全相同、区段编号不同（`SEGM-N00x` / `SEGM-S00x`）。
在巡检路线按「北段」筛选时结果总数始终为 4000，最后一条 `PATR-4000` 保持「待确认」可办理。

### 虚拟滚动（挂载上限 80 行）

- `VirtualTable.vue` 只渲染可视区加缓冲行，窗口计算抽到 `virtual-window.ts` 的纯函数，
  硬上限 `MAX_MOUNTED_ROWS = 80`；8000 条全量、4000 条筛选结果下 DOM 挂载都不超过 80 行，
  页脚实时显示当前挂载行数，结果总数不受影响。
- 工具条提供「跳到首项 / 跳到尾项 / 按路线编号定位」。跳尾项时窗口整体前移，
  最后一条匹配路线一定被挂载，不会因减少挂载漏掉可办理路线。
- 筛选条件、已选路线与滚动位置存于 sessionStorage；办理后返回列表自动还原原查询与定位。

### 管线区段办理确认

- 巡检路线行内「区段核对」打开面板，先核对本次选中路线实际覆盖哪些区段（按区段编号精确
  匹配，绝不靠桩号推断），再对单个覆盖区段「办理确认」。
- 南北段起止桩号相同时，只覆盖北段的路线仅确认北段；南段在「同桩号但不覆盖」清单中
  保持待确认，不联动。
- 受理记录独立落盘（`pipeline-patrol:segment-check-records`），在区段「受理记录」或
  路线「核对结果」里都能查到实际受理的路线编号、覆盖区段与桩号范围。

### 撤回与确认相遇的冲突处理

- 先办成后撤回：已确认区段与受理记录都保留，仍可按编号找回路线（此时为「已撤回」）。
- 先撤回后确认：办理被拦截，但写入「待确认冲突」受理留痕，区段保持待确认；
  值班员通过记录的「找回原路线」回到列表定位该路线，并能看到本次确认的覆盖结论。
- 跨标签页：两个存储都监听 `storage` 事件，另一标签页撤回后本页缓存自动失效。

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 管线区段 | `segment` | 管线区段 | 区段编号、起点桩号、终点桩号 |
| 巡检路线 | `patrol` | 巡检路线 | 路线名称、覆盖区段、巡检频次 |
| 隐患记录 | `finding` | 隐患记录 | 隐患类型、发现时刻、所在桩号 |
| 泄漏检测 | `leak` | 泄漏检测 | 检测方式、浓度读数、检测时刻 |
| 压力记录 | `pressure` | 压力记录 | 压力数值、记录桩号、记录时刻 |
| 腐蚀评估 | `corrosion` | 腐蚀评估 | 评估位置、腐蚀等级、检测方法 |
| 维修登记 | `repair` | 维修登记 | 维修编号、维修内容、下达时刻 |
| 阴极保护 | `cathodic` | 阴极保护 | 保护点位、电位读数、测量时刻 |
| 阀门台账 | `valve` | 阀门台账 | 阀门编号、开关状态、所在桩号 |
| 标志桩 | `marker` | 标志桩 | 桩号名称、桩体类型、埋设位置 |
| 穿越记录 | `crossing` | 穿越记录 | 穿越类型、穿越位置、防护措施 |
| 廊道巡查 | `rightofway` | 廊道巡查 | 巡查段落、侵占类型、发现时刻 |
| 涂层检测 | `coating` | 涂层检测 | 检测段落、涂层类型、破损程度 |
| 清管记录 | `pigging` | 清管记录 | 清管器编号、收发站名称、运行时刻 |
| 应急演练 | `drill` | 应急演练 | 演练主题、参与班组、演练日期 |
| 作业许可 | `permit` | 作业许可 | 许可编号、作业内容、有效期至 |
| 承包商日志 | `contractor` | 承包商日志 | 承包商名称、工作内容、施工日期 |
| 班组交接 | `turnover` | 班组交接 | 交班人员、接班人员、交接地点 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `pipeline-patrol:entries` 这一项，或调用 `resetModule(模块)`。
