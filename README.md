# 智农产交 · 农村产权与回建房智慧交易鉴证平台 (`rural-property-exchange`)

面向《交易平台服务清单》（7 大子系统、71 项服务模块）打造的**模块化全栈生产原型与工程基座**。

## 1. 最优技术选型架构

| 层级 | 技术栈 | 说明 |
| :--- | :--- | :--- |
| **前端工作台与门户** | Vue 3 + TypeScript + Vite + TailwindCSS | 覆盖门户、公众工作台、产权工作台、交易管理台、小程序申报模拟器、AI 材料管家 |
| **GIS 与三维数字孪生** | Leaflet + 遥感卫星影像 + Turf.js 空间拓扑引擎 + 3D 宗地拉伸查看器 | 实时计算宗地亩数、CGCS2000 拐点桩号、**`ST_Intersects/Overlap` 空间权属重叠红框拦截** |
| **可视化大屏与电子证照** | ECharts 5 + SVG 矢量宗地套打 + QRCode + SHA-256 防伪指纹 | 区域交易热力看板、带防伪二维码与界址图的《农村产权/回建房交易鉴证书》在线验真与自助打印 |
| **后端与实时竞拍引擎** | Node 22 + Express + WebSocket (`ws`) + SQLite WAL（可平滑切换 PostgreSQL + PostGIS） | 零外部依赖秒级启动；支持保证金冻结校验、**最后 180 秒出价自动顺延**、止价预警、CSV 台账导出 |
| **政务联审与 AI 管家** | 三级状态机 + 12 类法定场景规则库 + 3 套政务签章通道 | 村初审→区复审→市终审、**容缺先行受理**、**15 工作日超时督办**、双端公示、乡镇调解与仲裁移送 |

## 2. 71 项服务清单与代码模块对照

1. **网站门户平台 & 公众工作台（第 1–18 项）**：`web/src/views/PortalHome.vue`、`web/src/components/GisMapPanel.vue`
2. **产权工作台（第 19–28 项）**：`web/src/views/PropertyBench.vue`、`web/src/components/Parcel3DModal.vue`、`web/src/components/CertificateModal.vue`
3. **实时竞拍与交易管理工作台（第 29–44 项）**：`web/src/views/BiddingHall.vue`、`web/src/views/AdminBench.vue`、`server/src/services/gisService.ts`
4. **回建房交易鉴证（第 45–61 项）**：`web/src/views/RelocationCert.vue`（含小程序/网站双渠道、三级审核、容缺补正、15 日督办、村委电子屏公示、调解与仲裁对接）
5. **智能交易助手 & 智能材料管家（第 62–70 项）**：`web/src/views/AiButlerView.vue`、`server/src/services/aiButler.ts`
6. **全域可视化大屏（第 10、14、15、43 项）**：`web/src/views/BigScreenView.vue`

## 3. 快速启动与测试

门户提供独立的公开入口：交易项目 `/projects`、项目详情 `/projects/:id`、竞价项目 `/auctions`、成交结果 `/results` 和交易公告 `/notices`。项目目录保留筛选条件和页码，链接可直接分享。公开页面使用 `/api/public` 只读接口。

竞价工作台仍用于演示，采用示例身份与模拟保证金。

```bash
# 运行端到端自动化测试（GIS重叠拦截、延时竞拍、签章出证、回建房容缺三级联审、AI材料核验）
pnpm test

# 构建前端与后端并启动一体化服务（默认监听 http://127.0.0.1:18680）
pnpm build
pnpm start

# 或前后端热更新开发模式
pnpm dev:server
pnpm dev:web
```
