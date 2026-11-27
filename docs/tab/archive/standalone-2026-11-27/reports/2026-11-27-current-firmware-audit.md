# ESP32 当前固件只读审计

日期：2026-11-27
串口：`/dev/cu.usbserial-1140`
芯片：ESP32-D0WD rev 1.1，MAC `58:2a:bd:97:f8:a8`

## 结论

课程画面没有更新的直接运行时线索是固件在日期选择后输出 `TAB_SKIP_ALREADY_DISPLAYED`，没有输出课程帧下载或刷新事件，随即进入 `TAB_SLEEP seconds=73360`（约 20 小时）。这说明本轮更新被“已显示”条件跳过，下一次尝试也要等深睡计时结束。当前串口证据支持“同一天内容变化被去重/跳过”这一根因；由于工作区没有与板上二进制对应的 `TAB_*` 固件源码，无法从源码确认这个判定键究竟是日期、课程版本还是帧修订号。

联网不是本轮最终阻塞点：主网络尝试 3 次失败，备用网络随后连接成功并完成时间同步。启动日志另有 `No core dump partition found`，设备继续运行，和本次跳过刷新不是同一故障。

## 固件与启动槽证据

- 当前 OTA 记录 `ota_seq=1`，启动槽为 `app0`。
- 分区表：`app0` 地址 `0x10000`、大小 `0x140000`；`app1` 地址 `0x150000`、大小 `0x140000`；`spiffs` 地址 `0x290000`、大小 `0x170000`。
- `app0` 读回镜像通过 ESP32 镜像校验，7 个段，包含 ESP-IDF 4.4.7 构建信息及 `TAB_WIFI_*`、`TAB_DATE_SELECTED`、`TAB_FRAME_SELECTED`、`TAB_REFRESH` 等运行日志字符串。
- 当前 `app0` 与工作区 Hello World 固件不匹配；`app1` 开头 340,608 字节为擦除态 `0xFF`。屏幕上的静态图像不能单独证明当前固件，因为墨水屏断电后会保留上次图像。

## 启动串口摘录

```text
TAB_WIFI_CONNECT role=primary attempt=1
TAB_WIFI_CONNECT role=primary attempt=2
TAB_WIFI_CONNECT role=primary attempt=3
TAB_WIFI_CONNECT role=backup attempt=1
TAB_WIFI_CONNECTED role=backup
TAB_TIME_SYNCED
TAB_DATE_SELECTED date=2026-11-27
TAB_SKIP_ALREADY_DISPLAYED
TAB_SLEEP seconds=73360
```

## 需要源码确认的风险项

板上固件字符串报告刷新帧 `bytes=48000`。排线标记及设备型号对应的 GDEM075F53 是 800×480 四色屏；该面板的 2bpp 全帧是 96,000 字节。48,000 字节恰好是 800×480 的 1bpp 大小。若该日志统计的是完整原始面板帧而非中间位图/压缩数据，则需核查位深转换和面板驱动格式；仅凭字符串不能断言它已经导致本轮不刷新。

## 安全范围

本次只读回应用槽、分区表、OTA 记录并采集串口日志；没有写入固件、擦除 Flash 或读取 NVS/Wi-Fi 凭据。`app0-full-partition.bin` 是原样 1.31 MB 分区读回件，包含应用后的填充区。
