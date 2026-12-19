# RV32 五级流水线处理器与实景图像处理平台（A+B+C 唯一单模式融合版）

基于 **Digilent Zybo Z7-10（`xc7z010clg400-1`）** 的 PS+PL 软硬件协同 RISC-V 系统。**只需唯一一套 Bitstream、唯一一套 ARM ELF 与一次烧录**，即可在同一块开发板、同一根 USB 串口上同时使用全部 A+B+C 功能，**无需切换模式或重新烧录**。

| 功能项 | 唯一统一模式（Unified A+B+C） | 实现模块 |
|---|---|---|
| 五级流水线 | ✅ 支持（唯一核心 `hw/core/rv32_pipeline.v`） | IF/ID/EX/MEM/WB + 前送/停顿/冲刷 |
| 基础汇编指令与在线汇编编程 | ✅ 支持（任意 64 条 RV32I + 标签/`.equ`/`.image`） | `fpga_top_dynamic_0` (`0x42C00000`) |
| 动态分支预测对比 | ✅ 支持（IF 级 64 项 BHT+BTB，1319→1258 拍，误判 63→2） | `rv32_pipeline.v` + 菜单 `17/18` |
| Vivado ILA 硬件抓波 | ✅ 已内置（配套 `board/unified/debug_nets.ltx`） | `u_ila_0` (1024 深度) |
| 外设按键单步与现场绘图/回读 | ✅ 支持（实体 `BTN0~3`、`SW0~3` 随时直接操控） | `panel_0` (`0x41200000`) |
| LED / RGB 六色状态显示 | ✅ 支持（`LD0~3` 事件/档位 + `LD6` 六色灯） | `hw/panel64_top/pins.xdc` |
| 64×64 四档分辨率图片处理 | ✅ 支持（`BTN2` 切换 `8/16/32/64` + 4 档代码优化） | `panel_0` 双缓冲 + `bridge.py` |
| 本地宠物/实景采样与 PNG 导出 | ✅ 支持（8×8 采样入板 & 64×64 实景边缘检测） | `web/shared/pet.js` + `photo.js` |

---

## 一键启动（唯一流程，无需打开 Vivado / Vitis）

1. 确认开发板跳线 `JP5 = JTAG`、`JP6 = USB`，单根 Micro-USB 线接 **`J12 (PROG UART)`**，上电（`SW4 = ON`）。
2. 双击根目录 **[Run-Board.cmd](Run-Board.cmd)**：一次性烧录唯一融合位流 `board/unified/riscv_unified.bit`（时序闭合 **`WNS = +1.650 ns`**）与统一固件 `board/unified/riscv_unified.elf`。
3. 双击根目录 **[Run-Web.cmd](Run-Web.cmd)**：启动统一串口桥 `board/unified/bridge.py`，自动打开 **`http://127.0.0.1:8765/`**：
   - `http://127.0.0.1:8765/`：主工作台（C 组 64×64 实景边缘检测 + 实体按键同步，内嵌 A+B 实验室）
   - `http://127.0.0.1:8765/image`：全屏打开 A+B 融合实验台（动态分支预测 + 在线汇编器 + 宠物采样，点“连接开发板”自动共享同一串口！）
   - `http://127.0.0.1:8765/lab`：基础 17 项五级流水线教学实验台

> 完整现场演示流程与答辩讲稿请看：**[docs/完整演示流程.md](docs/完整演示流程.md)**；底层硬件与协议架构请看：**[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**。

---

## 工程目录结构

```text
Risc_v/
├── Run-Board.cmd                 # 唯一 JTAG 烧录脚本（一次烧录，A+B+C 全就绪）
├── Run-Web.cmd                   # 唯一本地串口桥与网页服务启动脚本 (127.0.0.1:8765)
├── RV32-Unified.html             # 便携离线/在线主入口（64×64 面板 + 内嵌 RV32-Image）
├── RV32-Image.html               # 便携入口（A+B 融合：分支预测 + 汇编器 + 宠物采样）
├── RV32-Lab.html                 # 便携入口（基础 17 项五级流水线教学实验台）
├── board/unified/                # 唯一完整上板交付包
│   ├── riscv_unified.bit         # 统一融合位流 (WNS +1.650ns, 含 ILA)
│   ├── riscv_unified.elf         # 统一融合 ARM 固件 (菜单 0..18 + 64×64 协议)
│   ├── riscv_unified.xsa         # 配套硬件平台文件
│   ├── debug_nets.ltx            # Vivado ILA 硬件抓波探针
│   ├── ps7_init.tcl / run.tcl    # XSCT 初始化与烧录脚本
│   ├── timing_summary.rpt        # Vivado 2025.2 时序闭合报告
│   ├── bridge.py / Live.html     # 统一串口桥接服务与主页面
├── hw/                           # 硬件 RTL、唯一 BD 脚本与仿真
│   ├── core/rv32_pipeline.v      # 统一五级流水线核心（含 64 项 BHT/BTB 分支预测）
│   ├── unified/                  # 唯一单模式 Vivado 2025.2 工程与构建脚本
│   ├── serial_top/               # A+B 动态加载顶层 RTL 与 ILA 约束
│   ├── panel64_top/              # C 组 64×64 外设面板 RTL 与 Zybo 引脚约束
│   ├── shared/preset.tcl         # Zynq-7010 PS7 硬件预设
│   └── sim/                      # XSim 仿真（tb_predict.sv / tb64.sv / run_sim.cmd）
├── sw/unified_app/               # 统一 ARM 固件源码 (main.c + build_elf.ps1)
├── web/                          # 共享引擎 (shared/{sim,pixels,pet}.js) 与三套前端源码
├── tests/                        # 一键全链路验证 (powershell -File tests/run_all.ps1)
└── docs/                         # 完整演示流程、架构契约与实板证据
```
