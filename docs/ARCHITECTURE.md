# 系统统一架构与三组接口契约（ARCHITECTURE）

本文档说明 `merge-abc` 分支如何将 **A 组（宠物采样）**、**B 组（动态分支预测与汇编器）** 与 **C 组（Zybo Z7-10 板载外设与 64×64 联动）** 统一至单一工程框架，消除重复代码与地址冲突。

---

## 1. 硬件架构：单一核心 + 双构建目标

全仓仅保留一份处理器核心 **[hw/core/rv32_pipeline.v](../hw/core/rv32_pipeline.v)**（RV32I 五级流水线 + EX/ID/WB 数据前送 + Load-Use/分支停顿 + IF 级 64 项 2-bit BHT/BTB 动态分支预测 + 滚动 32 拍 Trace）。

由于两种实板形态均使用 Zybo Z7-10 的同一组物理外设引脚（`SW0~3`、`BTN0~3`、`LD0~3`）及 AXI GPIO 地址 `0x41200000`，系统明确划分为两个独立的 Bitstream 构建目标：

| 构建目标 | 顶层 RTL & 脚本 | PS–PL 通信总线与基址 | 板载外设用途 | 适用演示 |
|---|---|---|---|---|
| **目标 1：`serial_top`** | `hw/serial_top/riscvsingle_dynamic_load.v` + `create_hardware.tcl` + `gpio.tcl` | `axi_uartlite_0` (`0x42C00000`, 115200 8N1) + `board_gpio` (`0x41200000`, 8-in/4-out) | 通过 `board_io.c` 映射运行状态灯（`IDLE/BUSY/PASS/ERROR`） | 动态加载任意 64 条 RV32I 程序、动/静态分支预测实测、4×4～16×16 在线汇编实验 |
| **目标 2：`panel64_top`** | `hw/panel64_top/panel.v` + `build.tcl` | `gpio` (`0x41200000`, 32-in `monitor` / 16-out `sel`) + PS `UART1` (`0xE0001000`) | 4 模式切换、真单步/暂停、LED 事件/分组回读、LD6 RGB 六色、实体按键切 8/16/32/64 四档分辨率 | 64×64 实景照片边缘检测、四档分辨率与四种优化实体操控及实时网页联动 |

> **核心兼容性说明**：`hw/panel64_top/panel.v` 实例化 `hw/core/rv32_pipeline.v` 时默认接 `.predict_enable(1'b0), .trace_tail(1'b0)`，以严格保持 16 组 8/16/32/64 周期基准（1289 / 5129 / 20489 / 81929 拍）与 `tb`/`tb64` 仿真断言一致；若后续需在 64×64 面板上直接启用 B 组硬件动态分支预测，只需将 `.predict_enable()` 接入开关信号即可。

---

## 2. 通信协议与内存映射

### 2.1 目标 1（`serial_top` + `sw/serial_app/helloworld.c`）
- **串口命令集**（AXI UART Lite，小端序）：
  - `0x10` `CMD_LOAD_CODE`：下发 2B 长度 + 机器码 → 回复 `0x06` (`ACK`)
  - `0x20` `CMD_RUN`：传统静态运行（捕获前 32 拍） → 回复 `0x0F` (`DONE`)
  - `0x21` / `0x22`：动态分支预测运行 / 静态对照运行（捕获尾部滚动 32 拍）
  - `0x30` `CMD_GET_RESULT`：读回 `x12`（4B）
  - `0x40` `CMD_READ_DMEM`：按字节地址读回 DMEM（4B）
  - `0x50` `CMD_GET_STATS`：读回 `cycles / stalls / forwards / redirects / retired`（20B）
  - `0x51` `CMD_GET_TRACE`：读回 32 条 64-bit 流水线与预测轨迹
  - `0x52` / `0x53` / `0x54`：读回 `branches / misses / taken_count`
- **Packed Row ABI（4×4～16×16 汇编模板）**：`x12 = 0x5200 + N`，输入按 16-bit 行压缩存于 `DMEM[0x00..]`，输出每行 1 字存于 `DMEM[128..128+4(N-1)]`。

### 2.2 目标 2（`panel64_top` + `sw/panel64_fw/uart.c` + `bridge.py`）
- **上行状态帧（板 → PC）**：PS 端 OCM 固件每 ~75 ms 通过 `UART1` 发送一行十六进制 `RV3 <11个状态字> <输入字...> <输出字...> <XOR校验>\n`，由 `bridge.py` 转发给 `http://127.0.0.1:8765/frame`。
- **下行图像帧（PC → 板）**：总长 684 字节 = 帧头 `0xA5 0x5C` + 四档打包图像数据（680 字节：8×8 占 8B、16×16 占 32B、32×32 占 128B、64×64 占 512B）+ 控制字节（`bit[4:3]` 尺寸、`bit[2]` 自动运行、`bit[1:0]` 优化模式）+ XOR 校验字节。

---

## 3. Zybo Z7-10 引脚约束表

| 外设 | 引脚（Bank / Package Pin） | 电平标准 | 功能说明 |
|---|---|---|---|
| `sw[3:0]` | `T16`, `W13`, `P15`, `G15` | LVCMOS33 | 页面选择、优化模式选择、紫色绘图 4-bit 输入 |
| `btn[3:0]` | `Y16`, `K19`, `P16`, `K18` | LVCMOS33 | 页面切换、单步/分辨率切换、暂停/后退、运行/前进 |
| `led[3:0]` | `D18`, `G14`, `M15`, `M14` | LVCMOS33 | 运行事件指示（重定向/停顿/前递/完成）、分辨率档位灯、青色结果回读 |
| `led6_r/g/b` | `V16`, `F17`, `M17` | LVCMOS33 | 六色页面/状态灯（蓝待机、绿运行、白完成、紫绘图、青回读、黄配置） |

---

## 4. 前端共享引擎与构建依赖

三套离线/实板网页全部共享 **[web/shared/](../web/shared)**，消除旧版副本漂移：
1. `web/image_studio/build.py` 读取 `web/shared/{sim.js, pixels.js, pet.js}` → 输出根目录 `RV32-Image.html`。
2. `web/panel64_live/build.py` 读取 `web/shared/{sim.js, pixels.js}`、示例图与**最新 `RV32-Image.html`** → 输出 `board/panel64/Live.html` 与根目录 `RV32-Photo64.html`。
3. `web/pipeline_lab/build.py` 读取 `web/shared/sim.js` → 输出根目录 `RV32-Lab.html`。
