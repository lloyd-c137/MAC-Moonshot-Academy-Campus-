# Moonshot Academy Campus (MAC) — 校园能量系统迭代记录

**项目地址**：https://mac.moonshotacademy.space  
**演进版本**：`fa865d6`（初始基线）→ `aad3012`（能量审计闭环）→ `08eb309`（模型校准与交互深化）

---

## 一、为什么要做这次迭代

在迭代前的版本（`fa865d6`）中，MAC 已经是一个可用的校园交互地图：它基于 FF-01 平面图重建了 3D 空间、接入了 M104 的实时温湿度与 CO₂ 传感器、支持室内寻路，并带有一个照明能耗面板。

但在实际使用与复盘时，我们发现一个很根本的问题：**旧版本里的“能耗”和“环境”是割裂的。**
照明面板只能算出“当前开了多少瓦、每小时花多少钱”，却回答不了更本质的问题：
- 这些电能进入教室后，究竟有多少转化成了真正服务学习者的有效光照，又有多少变成了热能散失或空室里的无效待机？
- 房间里的温度、湿度、CO₂ 和照明负荷之间，有没有可量化的联系？
- 如果我们真的想在校园里节能，问题最大的瓶颈在哪里？改了之后能省下多少度电、少排多少二氧化碳？

这次迭代的核心，就是把 MAC 从一个“静态的照明开关计算器”，推进成一个**数据透明、可量化推演、能经受追问的校园能量系统**。

---

## 二、第一轮迭代（`fa865d6` → `aad3012`）：把孤立数据串成能量链条

### 1. 构建 7 变量能量循环模型
我们在 [energyAuditModel.ts](file:///Users/mac/Multivac_lab/MAC/MAC-Moonshot-Academy-Campus-/src/services/energyAuditModel.ts) 中，把 FF-01 平面图里 105 个用电房间的数据串成了一条完整的能量与环境链条，共追踪 7 个变量：
- **输入端**：`electrical_input_w`（照明电功率）
- **转化与散失端**：`illuminance_lux`（桌面照度，按流明法估算）与 `thermal_loss_w`（LED 约 75% 电能以显热形式进入室内空气）
- **环境状态端**：`ambient_temp_c`（室温）、`relative_humidity_pct`（相对湿度）、`co2_ppm`（室内 CO₂ 浓度，作为人员在室与通风状态的代理指标）
- **结果端**：`utilization_efficiency_pct`（在室有效利用率）

这 7 个变量缺一不可：去掉照度就变成了盲目省电，去掉热散失就解释不了照明对室内热环境的影响，去掉 CO₂ 和在室率就分不清“正在上课的耗电”和“人走灯未关的浪费”。

### 2. 建立数据透明的审计数据库与报告
为了让系统里的每一个数字都经得起核查，我们没有把估算值伪装成实测值：
- **空间与数据对齐**：沿用 FF-01 的 `space_id`，生成 735 条标准英文记录（105 个空间 × 7 变量）。每条记录都明确标注 `timestamp`、`method`、`value`、`unit`、`uncertainty`（不确定度）以及 `source_type`（`measured` 实测 / `estimated` 估算 / `cited` 引用）。
- **开放查询与导出**：在网页端加入了可按空间、变量、数据来源筛选的数据库视图，同时提供一键导出 CSV / JSON 与离线命令行脚本（`npm run export:energy-audit`），方便直接导入飞书表格或 Google Sheets 做二次分析。
- **完整模型文档**：同步沉淀了英文建模报告（[CYCLE2_ENERGY_AUDIT_REPORT.md](file:///Users/mac/Multivac_lab/MAC/MAC-Moonshot-Academy-Campus-/docs/CYCLE2_ENERGY_AUDIT_REPORT.md) 及弹窗内 `Model Report`），写明系统边界（纳入 105 间室内照明，诚实排除未分项计量的中央空调主机、厨房燃气与室外照明）、核心公式、瓶颈分析、局限性与 AI 使用说明。

### 3. 让能量流在地图与图表中“活”起来
- **地图节点透明化**：点击 3D/2D 地图上任意用电房间，详情面板（[ContextDetailPanel.tsx](file:///Users/mac/Multivac_lab/MAC/MAC-Moonshot-Academy-Campus-/src/components/ui/ContextDetailPanel.tsx)）会直接展示该房间的 `Energy Audit Node` 卡片，列出照度、热损失、利用率、CO₂ 及其来源与误差范围。
- **三类联动图表**：在能耗面板接入独立的审计仪表盘（[EnergyAuditModal.tsx](file:///Users/mac/Multivac_lab/MAC/MAC-Moonshot-Academy-Campus-/src/components/ui/EnergyAuditModal.tsx)），提供 **能量流桑基图**、**6 大校园区域效率对比柱状图** 与 **24 小时负荷及 17:40 后空室浪费趋势图**。拨动房间灯具开关或切换 H1–H4 改进假设，全部图表与数据即时重算。

### 4. 全链路测试中暴露并修掉的问题
在用真实浏览器（Playwright）从头走到尾的过程中，我们抓出了几个单靠看代码容易忽略的细节缺陷并逐一修复：
- **`Escape` 键关闭失效**：全局地图快捷键与弹窗监听发生冲突，修复为捕获阶段拦截（`stopPropagation`）并补充弹窗状态保护与点击遮罩关闭；
- **桑基图左侧条带错位**：原实现按分支索引均分纵坐标，各分支权重差异大时会出现视觉错位，改为累计堆叠后左右严格对齐，并兼容全关灯（`0.00 kW`）状态；
- **弹窗跳转后的状态残留**：从数据库点击房间号跳回地图后，再次打开仪表盘会停留在旧筛选页，优化为重开时回到主视图；
- **表格导出乱码风险**：在 CSV 导出头部加入 UTF-8 BOM，确保 Excel 与飞书表格直接打开不乱码。

---

## 三、第二轮迭代（`aad3012` → `08eb309`）：深挖模型漏洞与现实意义

第一轮跑通之后，我们换到“质疑者”的视角重新审视整套模型，又发现并解决了三个关键问题：

### 1. 修正 24 小时日电量积分漏洞
在复核 H1（17:40 后空室自动关灯）时，我们发现一个隐藏的数学不一致：虽然 24 小时曲线在 18:00 之后明显下降了，但顶部的 `dailyKwh` 仍是按“瞬时功率 × 13 小时”近似计算的，导致勾选 H1 后日电量卡片没有同步下降。
- **修复**：改为直接对 24 小时负荷曲线做离散积分（$E_{24h} = \sum P(t)\Delta t$），并让 H1–H4 每张假设卡片都实时计算自身的真实日节电量（`kWh/d`）与降幅百分比，彻底去掉静态估算标签。

### 2. 引入线性回归与碳排放换算
- **OLS 最小二乘回归**：针对 105 个空间计算“房间面积 → 照明电功率”的线性回归方程与 $R^2$，把空间尺度与能耗的关系用统计指标明确表达出来。
- **把电量放回真实的环境与气候语境**：结合华北电网排放因子（`0.581 kg CO₂/kWh`）与 180 天学年，将校园每日节省的电量换算为年度电费与二氧化碳减排吨数（`kg CO₂/day`、`t CO₂/year`），让一个教室里的关灯动作和更宏观的能源与碳排放问题建立直接联系。

### 3. 区域下钻与可复现验证
- 区域效率柱状图支持**点击任意区域直接下钻**到数据库对应列表，方便追查具体是哪些房间拉低了整体效率；
- 扩充自动化测试脚本（[test_energy_audit.ts](file:///Users/mac/Multivac_lab/MAC/MAC-Moonshot-Academy-Campus-/scripts/test_energy_audit.ts)），将 7 变量完整性、全英文字段、桑基图 100% 能量守恒、OLS 回归 $R^2$、H1 严格降耗与 CSV 导出全部固化为自动校验，确保后续任何改动都不会破坏模型一致性。

---

## 四、当前版本的真实边界与后续方向

这次迭代始终坚持一个原则：**不把估算当实测，不为了好看隐藏局限。**

- **已验证的事实**：30 间教室有实地灯具计数（±5%），食堂 A114 有灯具统计（±10%），M104 接入了实时硬件传感器（温湿度 ±0.3 °C / CO₂ ±40 ppm），代码构建、单元测试与浏览器全链路均零报错并通过线上部署验证。
- **仍待补强的现实环节**：其余 74 个房间的灯具数量仍基于面积密度估算（±20%），桌面照度与 24 小时在室曲线尚未在全校逐间实测校准。下一步最有价值的迭代，是带着照度计和功率计做小规模抽样实测，把实测数据回填进数据库，进一步收窄模型的不确定度。

---

## 五、核心产出与复现方式

- **线上访问**：https://mac.moonshotacademy.space（打开顶栏「能耗」→「Cycle 2 能量审计仪表盘」）
- **离线数据库**：[mac-energy-audit-db.csv](file:///Users/mac/Multivac_lab/MAC/MAC-Moonshot-Academy-Campus-/data/energy-audit/mac-energy-audit-db.csv) / [mac-energy-audit-db.json](file:///Users/mac/Multivac_lab/MAC/MAC-Moonshot-Academy-Campus-/data/energy-audit/mac-energy-audit-db.json)
- **英文建模报告**：[CYCLE2_ENERGY_AUDIT_REPORT.md](file:///Users/mac/Multivac_lab/MAC/MAC-Moonshot-Academy-Campus-/docs/CYCLE2_ENERGY_AUDIT_REPORT.md)
- **一键校验与导出**：
  ```sh
  npm run test:energy-audit
  npm run export:energy-audit
  ```
