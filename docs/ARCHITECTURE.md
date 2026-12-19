# 统一单模式系统架构（Unified A+B+C ARCHITECTURE）

本分支 **`unified-abc`** 彻底取消双模式切换，将 A、B、C 三组工作整合为 **唯一一套 Bitstream + 唯一一套 ARM ELF + 唯一一套串口桥接**。

---

## 1. 硬件单 BD 融合架构（[hw/unified/create_hardware.tcl](../hw/unified/create_hardware.tcl)）

在同一颗 `xc7z010clg400-1`（50 MHz `FCLK_CLK0`）的唯一 Block Design 中，`processing_system7_0` 通过 `ps7_0_axi_periph`（`1 Master -> 2 Slaves`）并行驱动两条互不冲突的通道，两条通道底层均实例化**同一份核心 [hw/core/rv32_pipeline.v](../hw/core/rv32_pipeline.v)**：

```text
                       ┌── M00_AXI (0x42C00000) ──► axi_uartlite_0 ──► fpga_top_dynamic_0 (rv32_pipeline + BHT/BTB + ILA)
Zynq PS (Cortex-A9) ───┤
  (UART1 @ 0xE0001000) └── M01_AXI (0x41200000) ──► panel_gpio_0   ──► panel_0 (rv32_pipeline + 64×64 + SW/BTN/LD/LD6)
```

- **时序实测闭合**（[board/unified/timing_summary.rpt](../board/unified/timing_summary.rpt)）：`WNS = +1.650 ns`、`TNS = 0.000 ns`、`WHS = +0.022 ns`、`THS = 0.000 ns`（全部 31,138 条路径 0 违例）。
- **Vivado ILA 集成**：`u_ila_0`（1024 深度）已直接内建于同一 Bitstream 中，探针文件位于 [board/unified/debug_nets.ltx](../board/unified/debug_nets.ltx)。

---

## 2. 统一 ARM 固件无冲突复用协议（[sw/unified_app/main.c](../sw/unified_app/main.c)）

PS 端采用无 stdio 行缓冲的 `inbyte()` 逐字节分流调度，在单根 USB 串口（`115200 8N1`）上实现两套协议零干扰共存：

1. **收到单字节 `'?'`**（`bridge.py` 后台每 80 ms 按需轮询）：读取 `panel_0`（`0x41200000`）一致性快照，回复一行 `RV3 <hex...> <XOR>\n`，不打印菜单。
2. **收到帧头 `0xA5 0x5C`**（`POST /mask` 下发 684B 四档图像帧）：校验 XOR 后写入 `panel_0` 双缓冲并触发 `commit`，不输出多余文本。
3. **收到数字菜单 `0..18`**（`POST /serial` 或原生 Web Serial）：驱动 `fpga_top_dynamic_0`（`0x42C00000`）执行任意 RV32I 程序、动态/静态分支预测（菜单 `17/18`）、Packed Row `4..16` ABI 与 32 拍滚动 Trace，并顺带通过 `0x41200000` 回读当前 `Panel SW` 开关状态。

---

## 3. 统一本地服务路由（[board/unified/bridge.py](../board/unified/bridge.py)）

`bridge.py` 统一持有串口锁，对 `http://127.0.0.1:8765` 提供：
- `GET /`：主界面 `Live.html`（64×64 外设联动 + 内嵌最新 `RV32-Image.html`）
- `GET /image` / `GET /lab`：独立全屏打开 A+B 实验室与教学实验台
- `GET /bridge`：前端自动探测统一桥接在线状态
- `GET /frame` & `POST /mask`：C 组 64×64 面板实时快照与图像帧下发
- `POST /serial`：持锁暂停 `'?'` 轮询，执行 A+B 串口菜单并返回完整串口文本供 `protocol.js` 解析
