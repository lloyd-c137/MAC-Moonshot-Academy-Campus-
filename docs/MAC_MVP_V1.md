# Moonshot Academy Campus — MVP V1.0
日期：2026-12-08 | 状态：产品/技术实施基线；实际实现与验收状态以 `MAC_MVP_PROGRESS.md` 和 `MAC_MVP_ACCEPTANCE.md` 为准。原始方案代码基线：d156466a37fb63ba109091c2a74848e4f92c2f50

## 1. 产品与范围
MAC 是整套智慧校园系统；TAB 是其实体空间终端，非独立平台。唯一开发仓库为 MAC，正式固件位于 firmware/tab。核心用户为学生、教师、社团及活动组织者；行政、运维和访客为次要用户。支持普通教室、可预约教室、会议室、实验室；第一批仅在一间可预约教室部署一台 TAB，真实校园试点。其他场景不在新版范围。
北极星：学生走到教室门口，看到当前课程、下一节课、正在进行的活动，扫码完成真实预约，预约变化反馈至屏幕。
P0：空间身份及配置、双课程数据源、活动发布与关联空间、可用性与预约/取消、身份及权限、统一后台、设备认证/绑定/同步/缓存/重连。OTA 已获此前确认，保留独立验收工作包，不阻塞前期展示与预约闭环。
不纳入当前开发主线：门禁（长期已确认方向，仅暂缓）、触摸屏、NFC、环境传感器扩展、设施控制、公共宣传/报名、复杂布局编辑、批量部署。保留已有地图、导航、能耗、环境显示，不因 MVP 改造而回归。历史 V2 宽范围决策不能扩张本期范围。
已确认：有线持续供电，取消30天续航要求；场景互补；动态能力配置；Space/Device 分层，功能开关、模块排序及参数、远程配置同步为长期能力（MVP 固定布局仅支持必要开关）；一对一空间绑定、管理员迁移、绑定历史；统一核心硬件+可选组件。长期紧急通知及关闭维护规则不删除；本期只实现预约所需的关闭时间与禁用逻辑。

## 2. 现状和复用
现有 React/TypeScript/Vite/Three.js、Cloudflare Pages mac-github；文档记录域名 mac.moonshotacademy.space 和 mac.lloydev.site，部署需重新核验。
- src/data/sourceRooms.ts、src/services/spaceModel.ts、src/types/campus.ts：复用现有空间 ID/地图数据，避免第二套身份。
- src/features/tab/schedule.ts：复用/提取已有课程选择原语；移除生产路径中的 AP demo 范围、固定历史日期；不得保留 Web 与 TAB 两套时间判断。
- src/features/tab/RoomScheduleSection.tsx、functions/api/tab/week12.ts：历史 2026-11-02 至 06 数据和接口不得作为实时真值。迁移 UI 到统一 API，历史数据只作归档/明确标识的导入素材。
- src/features/tab/display/{model,render,mono1,profiles}.ts 和 device/manifest.ts：延续 view model、SVG、mono1、manifest、版本与 SHA 校验，升级为生产用途；验证 Workers 光栅化/中文字体/二维码。禁止新增平行渲染引擎。
- src/admin/AdminPage.tsx、src/config/campusConfig.ts：原后台 localStorage 不是权威存储；上线写入前必须加服务端认证/权限，迁移必要配置；保留地图/传感器配置功能。
- src/data/mockEvents.ts：不得作为真实活动或预约依据；仅保留明确测试/演示用途。
- firmware/tab/include/tab/device_core.hpp、src/main.cpp、src/panel/：复用帧校验、驱动及刷新代码，正式运行去除长时间 Deep Sleep 和固定帧；仅保留必要测试夹具。原机真实运行镜像与仓库源码不同，不能宣称原机已运行新版。
- 原 TAB 独立仓库仅作私有历史备份；迁移细节见 docs/tab/archive/standalone-2026-11-27/MIGRATION_STATUS.md。严禁发布原始 app0 dump、Wi-Fi 密钥、设备 token 或真实敏感课表到公开仓库。

## 3. 技术架构
模块化单体：MAC Web、Admin 和 TAB 共享 MAC API、Space Calendar、权限校验及持久层。继续使用现有 Pages；Pages Functions 提供 HTTP 接口；Worker Cron 调用同一套服务端业务模块执行同步/生成窗口，不另建业务后端。D1 为权威数据；R2 私有存储画面及 OTA 固件，授权 API 代理下载；优先按需缓存而非引入独立队列。设备 HTTPS；MVP 不引入 MQTT、Redis、微服务、K8s 或复杂消息基础设施。Cloudflare 实际绑定、环境权限、费用/限额和渲染兼容性待验证。预览/生产隔离，密钥仅服务端 secret；不得提交 .env、真实凭证或私有数据。

## 4. 数据模型与不变量
以下是设计默认值，具体 SQL 在实现阶段按现有代码最小化；不要求每个逻辑对象独立建表。
spaces(id 与既有几何空间 ID 对应, name, type, capacity, features, active)；space_policies(space_id, bookable, opening_hours, limits, capabilities)；users(id, verified_identity, role, state)；schedule_sources(space_id 唯一有效 source, external_place_id, coverage, last_success, freshness)；schedule_rules、schedule_exceptions；calendar_entries(id, space_id, type course/event/booking/closure, title, starts_at, ends_at, status, source, source_id, blocks_booking, updated_at)；events 和 bookings 仅保存专属属性，关联 calendar_entry，不重复存储另一份权威时间；devices、device_bindings、device_status、firmware_releases、audit_logs。
时间 UTC，显示及重复规则 Asia/Shanghai；区间半开 [start,end)，start<end。空间和设备一对一的当前有效绑定由 DB 约束；未绑定无空间读取权限；迁移必须原子撤销原授权并清除原缓存/画面，保留历史；新设备不能读任意 room。数据源唯一且显式切换，不自动混合或回退。外部记录以 source+scope+source_id 幂等 upsert；记录完整覆盖范围及 freshness；有效空列表与未知、失败、过期严格区分。个人信息、预约用途、教师姓名只在学校授权公开范围内展示；不导入学生名单。

## 5. Schedule / Space Calendar
每个空间独立配置 fixed 或 seiue，统一 provider 输出标准化课程记录，之后共用日历及投影。已确认 Fixed 支持 Excel/CSV 批量导入、周课表可视化编辑、单次调整、JSON/API 导入；支持每周/单双周、学期有效范围、节假日和临时调停课。建议预生成滚动30天，覆盖所有预约开放日期，基线/例外可追溯；单双周按学期明确锚点，不按自然周奇偶猜测。导入预览、字段校验、冲突报告、原子提交，旧重建课表不得直接当正式数据。
SEIUE：服务端 OAuth 客户端凭证、学校/空间 ID 映射、只读单向同步，默认5分钟及管理员手动刷新。以真实官方接口、授权 scope、限流和响应为准，未获凭证使用明确标记的测试 fixture，不能宣称真实接通。同步锁/幂等，完整成功才更新覆盖和有效状态；失败保留最后成功缓存并标记过期，不把缺失视为空闲；部分分页失败不可删除已有记录。
课程名称必填；授课教师、课程编号、教学班可选（建议默认，不导入学生名单）。当前课程 starts_at<=now<ends_at；下一节为当日未开始且有效的最早课程；当天无后续则显示今日课程结束或无后续，未知则提示不可用。排序确定性，时间重叠报告异常，不任意选择一条隐藏冲突。统一服务端投影供 Web/TAB 使用；无计划占用不等于现场无人。所有修改、课程时间边界及 freshness 变化驱动内容版本更新。

## 6. Events
授权管理员创建草稿、发布、编辑、取消；必需标题、空间、开始/结束、组织者；可选简介/封面（Web），公开范围受控。默认独占空间，发布前统一检查冲突；如活动源于已存在预约，关联同一占用记录，不产生第二条占用。仅发布且处于当前时间区间的活动作为 TAB 当前活动；在数据没有实时签到证据时表达“计划活动进行中”，不声称实测。活动与课程同时出现时不得隐藏冲突：共享同一占用的合法附属活动可与当前课程/预约信息一起显示；非法重叠明确标识。活动结束/取消自动恢复。活动发布者自助、报名、海报轮播暂缓。

## 7. Booking
地图/空间详情和 TAB 常驻二维码进入同一移动端预约页面；二维码是稳定公开空间链接，不携带用户/设备凭证。查询可用区间→认证→选择连续区间→服务端校验→原子确认→日历及 TAB 更新；用户查看/取消自己的预约；管理员处理冲突。
建议默认：学生及教职工（已验证学校身份）；仅显式开放空间；30分钟粒度，最长2小时，未来7天，普通可预约教室自动确认；用途可选，不公开身份或用途；取消未结束的本人预约；不支持周期预约。以上为未确认可配置默认值，实际校方规则/身份方式待确认。身份优先复用学校服务；备选学校邮箱 OTP（域名、邮件发送配置和授权未确定）；禁止 mock 登录或公开写接口进入生产。
冲突检查：existing.start<requested.end AND existing.end>requested.start，检查全部有效 blocking entries、关闭、开放时间、用户权限、数据新鲜度及完整覆盖。相邻允许。采用 D1 原子条件写入或约束/触发器+原子 batch；同一提交内完成检查、写入占用和预约专属记录，冲突须整体失败，不能普通 SELECT 后分开 INSERT；以真实并发测试证明。取消/管理员调整也使用统一写路径，幂等请求防重复。所有占用创建/修改（包括活动、固定课表导入）共享约束；权威希悦变更不得被旧预约阻止：保留事实、将受影响预约标冲突、暂停相关新预约、管理端提示/通知预约者（真实通知渠道未确定），不得静默删预约。数据未知或过期、覆盖不足时拒绝新预约；不可承诺未经验证的未来空闲。

## 8. Web / Admin / API
保留现有地图页面和详情组件；新增或复用 /spaces/:id、/spaces/:id/book、/events、/me/bookings、/login。/admin 唯一管理入口：Spaces/Schedules/Events/Bookings/Devices/Settings；配置持久化 D1，保护所有写入及敏感读取。Visitor 只读批准公开信息，Member 本人预约，Admin 按权限管理，Device 仅自身接口；服务端验证会话与授权、防 CSRF、输入验证、限流、审计、日志脱敏。Web 禁止持有希悦密钥；设备 token 唯一、随机、仅摘要存服务端，支持撤销/轮换；不在公共 QR 中携带 token。
建议 API 路径（按现有路由适配，不复制旧接口）：GET /api/spaces/:id/snapshot、/calendar、/availability；POST /api/bookings、POST /api/bookings/:id/cancel、GET /api/me/bookings；管理员 /api/admin/{spaces,schedules,events,bookings,devices}；设备见下一节。HTTP 错误区分不可用、权限、验证及冲突（409），所有写操作明确结果。

## 9. TAB 硬件与显示
现有审计：ESP32-D0WD rev1.1，4 MiB Flash，GDEM075F53 7.5英寸800x480四色 SPI；复用 GxEPD2 F53 驱动及 800x480 mono1（48,000 字节，MSB first，1=black）适配，不假设原始四色帧等同 mono1。现有 app0/app1 各1.25 MiB；具体主板、电源、接线和稳定供电额定值需实物核验；禁止自行操作校园市电，安装须校方/合格人员批准。无触摸屏或新增识别硬件。
单页面：空间编号、当前状态、当前课程（标题、起止时间、允许时教师）、当前活动（标题、时间）、下一节课（独立区域）、预约 QR。当前无课程显示空闲/已预约/活动/未知等实际计划状态；当前活动优先但保留当前课程信息（若两者同时合法存在），预约不公开个人身份。无未来课程则明确；离线/过期明显提示，不用颜色作为唯一信息。无实时时钟/轮播。中英文长标题、QR 可扫描、实际走廊可读性验证。
管线：统一 calendar→Space Snapshot→Display View Model→SVG→Workers 兼容成熟光栅化工具/中文字体→mono1→R2/授权 API→现有驱动。先做真实运行时渲染 spike，证明字体、QR、大小、CPU/内存可接受；若失败报告 blocker 并选择最小成熟替代，不自造 rasterizer、不将生产渲染留在开发机。内容哈希不包含每次请求时间；只有实际内容变化才刷新。

## 10. Device runtime / OTA
持续有线供电；Wi-Fi/HTTPS、证书验证、可信时钟、自动重连及退避；不再使用长时间 deep sleep，面板可休眠。服务端事件驱动生成/失效，设备用默认3秒轻量版本轮询发现变化（建议参数，测试5秒同步目标）；30秒心跳。边界预生成有效帧或及时按需生成，不能依赖5分钟希悦 cron 触发课程开始/结束；同日内容修改必须刷新。设备 API：GET /api/devices/me/config、/manifest、/frames/:revision、/firmware；POST /api/devices/me/heartbeat、/display-result、/update-result。身份绑定从服务端推导；禁止任意空间参数越权。Manifest 带 binding revision、schema/profile、有效窗口、freshness/lastSync、schedule revision、frame revision、byte_length、SHA256。设备校验授权、长度、SHA、有效窗口；成功物理刷新后才记录 displayed revision 并上报。处理并发变化、下载中断、错误帧、重启、日期边界；只刷新新帧，面板忙期间合并最新状态。
缓存最后有效帧及元数据；断网保留，超期/时钟不可信必须本地渲染明确过期/未知警告或切换预存警告帧；恢复后重同步。电子纸断电仍保留画面，不能保证断电时自动改标识，线上状态须体现离线；恢复供电后处理。设备注册、绑定、解绑、迁移/退役、在线状态、最后心跳、错误、固件/显示版本、实际刷新结果、远程重新同步。
OTA 独立工作包：私有 R2 固件、目标设备授权、签名验证（不是只做 SHA）、版本与硬件兼容、双槽更新、健康确认、失败回滚、结果上报；编译验证每槽<=1.25 MiB，必要时经用户确认改分区或硬件。现有分区不证明 bootloader 自动回滚已启用。首次可能需 USB 烧录；未经授权不刷写实体设备、不修改不可逆 eFuse。缺硬件/签名密钥/运行证据标 NOT_TESTED/BLOCKED，不宣称通过。

## 11. 性能及验收
沿用此前设计目标：冷启动10秒（定义为联网及业务就绪，物理屏另计）、MAC 内容变化至收到5秒、收到至刷屏完成30秒、网络恢复后重连15秒、心跳30秒、可用性99.9%（长期目标）。希悦外部变更另计5分钟同步及上游延迟。记录端到端时间及样本条件；3秒轮询单台全天约28,800版本请求/日，心跳另2,880；实际配额、延迟及消耗需验证，不承诺规模化。
验收建议（最终阈值 TBD）：真实固定课表导入、课程开始/结束及同日改动、活动开始/取消、扫码预约与取消、并发冲突、过期拒绝预约、授权与越权、设备注册/绑定、真实位图下载/刷屏、断网/重连、断电恢复、OTA升级/回滚、地图回归、供电安装安全。真实希悦需独立授权联调；7天连续试点、10次预约、无非计划人工干预、99.9%等是候选非冻结合同。区分代码测试、模拟、实物、线上和真实校园证据；不得以短期运行宣称长期可用性。

## 12. 实施顺序
M0 基础：现有路径审计、统一权威文档、D1 migrations、空间 ID seed/配置、身份/权限、隔离环境。保留地图与原功能。
M1 日历与固定课表：统一服务、重复/例外、导入/编辑、provider、希悦适配及同步状态、当前/下一节。
M2 终端联网：渲染 spike、生产 manifest/frame、注册/绑定、真机持续联网与屏幕刷新。先打通 Fixed→TAB；硬件不可用则保留未验收。
M3 活动：后台创建发布取消、占用关联、TAB 展示。
M4 预约：真实认证、扫码页面、原子冲突校验、取消、冲突处理、显示同步。
M5 运维/OTA：离线/重连、监控、签名与回滚实测。
M6 校园试点：安装授权、真实课表/用户和设备联合验收、记录未通过事项。
迁移：历史 Week12、模拟活动、localStorage 权威配置、固定帧/Deep Sleep 退出生产路径；确认无引用后清理，不误删地图或历史证据。复用现有代码，不为目录结构搬家。禁止独立 TAB 后端、重复管线、超前抽象及过度测试。一个实现分支、一个 PR，持续记录 milestone、commit、命令及证据；生产部署、真实设备刷写、真实用户数据导入均需相应授权。
外部 blockers：希悦真实凭证/授权；学校身份及预约规则；试点教室和供电安装；Cloudflare 实际 bindings/secrets/配额；Workers 渲染兼容；固件容量/回滚；最终试点阈值。以上不是已完成事项。
