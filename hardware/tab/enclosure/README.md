# TAB 01 · Silver

为走廊教室门旁的 7.5 英寸电子纸设计的横向壁挂外壳。银色圆角中框包住黑色遮光层，正面只留屏幕和居中的银灰色 Moonshot Academy Campus 字标。电源从底边接入，背面用两只钥匙孔挂接。当前版本供尺寸与工艺打样，尚未实装。

![正面效果](TAB-01.png)

## 正面字标

![正面字标](Front-mark.png)

**Moonshot Academy Campus** 字标采用常规大小写，水平居中，宽约 45 mm。与黑色遮光层处于同一平面，字形以独立银色油墨实体写入 STEP。`Front-mark.svg` 采用 180.4 × 120.4 mm 的盖片画板，从正面阅读。若从盖片内侧印刷，交给制版方按内印要求镜像一次。先做透光和色差样。

## 后盖铭文

![背面铭文](Inscription.png)

两行分别为 **Moonshot Academy Campus** 和 **Designed by L in Beijing**。两行中心分别距后盖下沿 12 mm、6.5 mm。挂板下沿在铭文上方。

- 一体成型时用 `TAB-01.step` 或 `STL/Back.stl`，实际凹刻 0.24 mm。浅灰填色只用于效果图。小字建议先做局部精度样。
- 单独打标时用 `Laser/Back-blank.step` 或 `Laser/Back-blank.stl` 配合 `Rear-mark.svg`。矢量稿从 STEP 凹刻底面提取，按背视方向，以后盖外接框左上角为原点，画板 186 × 126 mm。保留画板和原大比例，勿裁边居中。根据材料选用合适的打标或印刷工艺，勿在带凹刻的成品上重复加工。

## 模型与装配

仓库中的 `TAB-01-CAD.zip` 包含 CAD、两种后盖和正反面矢量稿。完整版的 `TAB-01.html` 可离线旋转、缩放、查看铭文和分解装配。以 STEP 的毫米尺寸为准，GLB、Blender 和 PNG 用于看效果。屏幕内容为排版样例，二维码只指向 MAC 首页。

| 部位 | 名义尺寸与处理 |
| --- | --- |
| 机身 | 192 × 132 × 20.2 mm，含挂板深 23.4 mm，平面角 R14。正视 +Y 向上，+Z 指向使用者 |
| 外壳 | `Unibody` 一体中框、`Carrier` 托板、`Back` 后盖和 `WallDock` 挂板。STL 独立放床，导入单位 mm |
| 盖片 | 单独加工 180.4 × 120.4 × 0.95 mm 透明盖片，遮光层和粘接层分开，正面字标为盖片内印 |
| 屏幕 | 玻璃相对显示区中心下移 3.15 mm，托板开 30 mm 排线槽。泡棉只压非显示区 |
| 电源 | 持续有线供电，未设电池。底边 USB-C 开口 14.4 × 7.4 mm，正视中心线往左 52 mm、离后盖面 8.35 mm |
| 壁挂 | 双挂点间距 122 mm，对准后下移 11 mm。四颗后盖螺钉及托板螺钉为简化件，未建螺纹 |

先从正面安装盖片和遮光层。从背面放入缓冲圈、屏幕、支承垫和托板，排线穿过下方缺口。主板与转接板分开贴装在后盖支承面，需短接线，接线和应力释放件未建模。接排线后再合盖。建议用非金属银色后盖，实测无线性能。

**试装前**核对手中屏幕、排线出口及允许弯曲半径、适配板方向、USB-C 中心、插头包胶和元件最高点。主板和适配板只建了简化包络。先核对螺钉底孔、公差与挂板滑入空间，再测防脱、承载和长期粘接可靠性。未验证前勿用于公共走廊安装。

面板尺寸依据 [GDEM075F53](https://www.good-display.com/product/546.html) 和[机械图](https://ueeshop.ly200-cdn.com/u_file/UPBG/UPBG827/2607/13/photo/GDEM075F53tuzhi.jpg)。板卡参考 [ESP32-L](https://www.good-display.cn/product/323.html) 与 [DESPI-C02](https://www.good-display.cn/product/505.html)。样机版本仍须核准。

## 重新生成

在脚本所在目录执行。macOS 需要 Arial、Helvetica Neue 和冬青黑体简体中文系统字体。替换字体后需重新检查字宽与细笔画。查看器使用仓库的 Three.js 和 esbuild，单独运行可用 `npm install --no-save three@0.186.0 esbuild@0.25.12` 安装。

```sh
OUT="$HOME/TAB-01-output"
uv run --no-project --python 3.11 --with cadquery==2.6.1 python tab.py "$OUT"
uv run --no-project --python 3.11 --with cadquery==2.6.1 python marking.py "$OUT"
uv run --no-project --python 3.11 --with bpy==4.3.0 --with 'numpy<2' --with pillow --with qrcode python studio.py "$OUT" all
node viewer.mjs "$OUT/TAB-01.glb" "$OUT/TAB-01.html"
```

`tab.py` 生成并检查装配实体和名义干涉。`marking.py` 回读 STEP，检查实体并输出轮廓。修改尺寸后须重新检查结构与装配。
