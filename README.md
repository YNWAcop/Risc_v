# RV32 五级流水线处理器与实景图像处理平台（A+B+C 三组融合版）

基于 **Digilent Zybo Z7-10（`xc7z010clg400-1`）** 的 PS+PL 协同 RISC-V 五级流水线处理器工程，融合三组全部成果，采用**单一核心 RTL、双硬件目标、共享前端引擎**的统一框架：

- **A 组（图像采样与掩膜）**：本地宠物/实景图像裁剪采样、掩膜绘制、PNG 导出与离线测试（已接入主实验台 [RV32-Image.html](RV32-Image.html) 与 [web/shared/pet.js](web/shared/pet.js)）。
- **B 组（动态分支预测与汇编工具链）**：IF 级 64 项 2-bit BHT + BTB 动态分支预测、ID 级恢复与统计计数、滚动 32 拍 Trace、在线 RV32I 汇编器与 4×4～16×16 按行打包描边程序（[hw/core/rv32_pipeline.v](hw/core/rv32_pipeline.v)）。
- **C 组（Zybo Z7-10 板载外设与 64×64 实板联动）**：SW/BTN/LED/RGB 实体控制（单步/暂停/绘图/回读/模式与四档分辨率切换）、AXI GPIO 团队接口驱动（`0x41200000`）、8×8 / 16×16 / 32×32 / 64×64 实景边缘检测与实时网页联动（[RV32-Photo64.html](RV32-Photo64.html)）。

---

## 快速上手（三套便携入口）

| 入口文件 | 核心功能 | 离线 / 实板 |
|---|---|---|
| **[RV32-Photo64.html](RV32-Photo64.html)** | **综合演示主入口（C 组 64×64 外设联动 + 内嵌 A+B 实验台）**：实体按键控 CPU、四档分辨率（8/16/32/64）、四种代码优化、真实照片边缘检测 | 离线双击打开；实板先运行 `Run-Panel64-Program.cmd` 再运行 `Run-Panel64-Live.cmd` |
| **[RV32-Image.html](RV32-Image.html)** | **A+B 融合实验台**：动态/静态分支预测对比（1319 vs 1258 拍）、在线 RV32I 汇编器、4×4～16×16 按行程序、本地宠物照片 8×8 采样与 PNG 导出 | 离线双击打开；实板运行 `Run-Serial.cmd` 并用浏览器连接 COM 口 |
| **[RV32-Lab.html](RV32-Lab.html)** | **五级流水线教学实验台**：17 项基础指令与冒险实验（加载暂停、数据前递、分支跳转） | 离线双击打开；实板同 `Run-Serial.cmd` |

> 完整现场演示流程与答辩讲稿请查阅：**[docs/完整演示流程.md](docs/完整演示流程.md)**；三组硬件/软件接口契约请查阅：**[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**。

---

## 统一工程目录结构

```text
Risc_v/
├── RV32-Photo64.html            # 便携入口：64×64 实板外设联动（内嵌最新 RV32-Image.html）
├── RV32-Image.html              # 便携入口：A+B 融合实验台（分支预测 + 汇编器 + 宠物采样）
├── RV32-Lab.html                # 便携入口：基础 17 项五级流水线教学实验台
├── Run-Serial.cmd               # 目标 1 一键 JTAG 烧录（串口动态加载版）
├── Run-Panel64-Program.cmd      # 目标 2 一键 JTAG 烧录（64×64 外设面板版）
├── Run-Panel64-Live.cmd         # 目标 2 启动 COM 串口桥与 http://127.0.0.1:8765/
├── hw/                          # 硬件 RTL、Vivado 2025.2 构建脚本与仿真（唯一源码源）
│   ├── core/rv32_pipeline.v     # 统一五级流水线核心（含 B 组 64 项 BHT/BTB 分支预测）
│   ├── serial_top/              # 目标 1：AXI UARTLite (0x42C00000) + AXI GPIO (0x41200000)
│   ├── panel64_top/             # 目标 2：64×64 四档分辨率外设直控面板 (AXI GPIO 0x41200000)
│   ├── shared/preset.tcl        # Zynq-7010 PS7 硬件配置预设（全仓唯一）
│   └── sim/                     # Vivado XSim 仿真测试台（tb / tb32 / tb64 / run_sim.cmd）
├── sw/                          # Zynq PS 端 ARM Cortex-A9 源码
│   ├── serial_app/              # 目标 1 Vitis 应用（helloworld.c + board_io.c/.h）
│   └── panel64_fw/              # 目标 2 裸机 OCM 固件（start.S + uart.c + build_fw.cmd）
├── web/                         # 前端源码（消除副本，共享引擎）
│   ├── shared/                  # sim.js（预测+64×64宽图）、pixels.js、pet.js
│   ├── image_studio/            # A+B 融合网页源码与 build.py
│   ├── panel64_live/            # C 组 64×64 联动网页源码、示例图与 bridge.py
│   └── pipeline_lab/            # 基础教学实验台源码与 build.py
├── board/                       # 精简上板产物（仅保留必需 BIT / ELF / XSA / TCL）
│   ├── serial/                  # 目标 1 上板包
│   └── panel64/                 # 目标 2 上板包（含 Live.html / bridge.py / Program.cmd / Live.cmd）
├── tests/                       # 统一自动化回归测试（运行 powershell -File tests/run_all.ps1）
└── docs/                        # 完整演示流程、架构契约、交接手册与实板证据 (evidence/)
```

---

## 一键全链路验证

在仓库根目录执行以下 PowerShell 命令，自动完成三套前端重编、JS/Python 回归、ARM 裸机固件编译以及 Vivado 2025.2 XSim RTL 仿真：

```powershell
powershell -ExecutionPolicy Bypass -File tests/run_all.ps1
```
