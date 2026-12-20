# XLAP 二值内轮廓实验

从 `codex/single-photo` 的 `658b0b3` 扩展。硬件源码提交为 `b4cabe43d2261cead9ae1fa969029bef8971e04d`。开发板仍只运行一个 `photo_0/core`。原灰度模式用八邻域、绝对值和阈值，XLAP 对照实验用四邻域二值内轮廓，两种算法的结果不能直接比较。

## 先看两种指令的结果

1. 在仓库根目录运行 `Run-Web.cmd --preview`，打开 [本机实验台](http://127.0.0.1:8765/)。在线编程区选择 **8×8 二值 · XLAP**，保留默认爱心和静态顺序取指。
2. 先选 **普通指令** 并点击 **离线模拟**，再切到 **XLAP · 独立 IP** 运行。图像区展示二值输入、参考轮廓和运行结果。同一输入、预测策略和执行来源的两次结果会显示逐像素对照。
3. 改为动态预测，重复对照。预测表只比较同一程序。切换输入、模式或运行来源不会拿旧图冒充新结果。选择当前照片时按像素中心采样，灰度小于 128 置 1，外围一圈清零。
4. 可复制只读反汇编或机器码到 **通用程序** 继续编辑。通用程序每次执行都会重置课堂 DMEM 有效位，地址 80 是十进制字节地址，即 `0x50`。

![爱心的普通指令与 XLAP 离线对照](evidence/xlap-preview.png)

## 指令与硬件

`XLAP rd, rs1, rs2` 用 custom-0 的 R 型布局，opcode 为 `0x0b`，funct3、funct7 均为 0。其余组合沿用不写回的非法指令路径。中心取 rs1 的 bit 0，rs2 的 bit 0～3 依次是上、下、左、右。每个样本只有 0 和 1。中心为 1 且至少一个邻点为 0 时写回 32 位的 1，否则写 0。高位忽略，x0 不变。

```text
网页 → /execute → PS UART1 → AXI GPIO 0x41200000 → photo_0 → rv32_pipeline
                                         EX 的 ea[0] ──→ conv_ip_0.center
                                         EX 的 eb[3:0] → conv_ip_0.neighbors
                                         EX 结果选择 ←── conv_ip_0.edge_out
                                         EX/MEM → MEM/WB → x12、SW
网页 ← /memory（地址 80，核对执行号）← PS ← DMEM
```

[组合 IP](../hw/peripherals/conv/rtl/conv_ip.v) 通过 [封装 Tcl](../hw/peripherals/conv/package.tcl) 注册为 `team.local:user:conv_ip:1.0`。它没有 AXI 地址、时钟或等待拍。CPU 已完成前送的操作数通过三个普通端口进出 IP。实际 BD 的三条连接见 [create_hardware.tcl](../hw/photo/create_hardware.tcl)。当前分支的 `photo_0` 承担顶层职责，历史串口、双核工程和旧版 HTML 不参与本次构建。

二值程序经现有 L 包执行，通过 M 包读出高 32 位。低 32 位来自 x12。先处理的像素放在高位。原灰度程序仍用 P 包和独立图像缓冲区。无需更新 PS 协议或重新编译未改动的单核 ELF。

## 短程序与 ILA

在通用程序区输入下列机器码，先离线模拟，将 DMEM 查询设为 80。连接开发板后可用同一程序复测。

```text
0x00100213
0x00E00293
0x0052060B
0x04C02823
```

- 第二条为 `0x00E00293` 时，x12 和 DMEM[80] 均为 1。换成 `0x00F00293` 时均为 0。
- 在二值 XLAP 模式下点击发送，网页先下发非零短程序，确认寄存器和内存都为 1 后才下发整图。旧位流会忽略该编码，因此空白图不适合作为兼容性检查。
- 在同批 BIT 和 LTX 上，设置 probe12（`dbg_xlap_ex`）为 1 触发。probe13 是中心，probe14 是四邻域，probe15 是返回位。核对 probe3（`dbg_alu`）和随后 probe4（`dbg_x12`）的值。整图模式下首次触发会命中自检，若要直接观察循环可另加 probe7（`dbg_ex`）等于十进制 45，即从 0 编号的 I46。
- [两组短程序 VCD](evidence/xlap.vcd) 由 XSim 生成，EX 有效区间分别从 750 ns 和 1530 ns 开始。该波形只记录 RTL 仿真，板上 ILA 仍需采集。

## 默认爱心实测值（XSim）

| 模板 | 预测 | 程序长度 | 退休指令 | 周期 | 停顿 | 有效 XLAP 拍 |
|---|---|---:|---:|---:|---:|---:|
| 普通 | 静态 | 53 | 1187 | 1319 | 64 | 0 |
| XLAP | 静态 | 54 | 1251 | 1383 | 64 | 64 |
| 普通 | 动态 | 53 | 1187 | 1258 | 64 | 0 |
| XLAP | 动态 | 54 | 1251 | 1322 | 64 | 64 |

四组结果均为 x12 = 1109661696、DMEM[80] = 2382402，64/64 像素一致。首版每像素用 6 条指令打包邻点再执行 1 条 XLAP，比普通版本的 6 条多 1 条。整图多 64 拍，未获得整图加速。爱心循环从 I35 开始，I46 为 `0x0052048B`，I53 的 BNE 偏移为 −72，I54 保存高 32 位。其他输入按实际 PC 计算偏移。

## 硬件构建记录

使用 Vivado 2025.2 在 xc7z010clg400-1 上从干净目录封装、综合、布局布线并生成 [配套下载文件](../board/photo)。时钟 50 MHz，[时序报告](../board/photo/timing_summary.rpt) 中 WNS 为 +1.756 ns，WHS 为 +0.008 ns，建立和保持违例均为 0。保持裕量很小，修改或重新实现后应检查新报告。

| 全设计资源（含 ILA） | 使用量 | 占比 |
|---|---:|---:|
| Slice LUT | 6780 | 38.52% |
| Slice 寄存器 | 5686 | 16.15% |
| BRAM Tile | 3.5 | 5.83% |
| DSP | 0 | 0% |

[资源报告](../board/photo/utilization.rpt) 给出全设计占用。[check_timing](../board/photo/check_timing.rpt) 无未约束内部端点或组合环。外部 8 个按键和拨码输入、7 个 LED 输出沿用原工程，未设置板级 I/O 延时。[DRC](../board/photo/drc.rpt) 无错误，调试核有 3 条 PDCN-1569 和 1 条 RTSTAT-10 警告。建图时 PS7 预设仍有 4 条 DDR DQS 负延迟告警，复位 IP 的只读极性参数由连接传播为 0。未修改 DDR 参数。未进行开发板下载、串口或 ILA 实测。

## 复现与交付检查

在干净的短英文路径下，从仓库根目录执行以下命令。使用本机 Vivado 2025.2 安装路径。

```powershell
node tests/xlap.cjs
node tests/program.cjs
python tests/photo_protocol.py
./tests/photo.ps1 -Bin 'D:/AMD/2025.2/Vivado/bin'
& 'D:/AMD/2025.2/Vivado/bin/vivado.bat' -mode batch -source hw/photo/build_hardware.tcl
python tests/check_photo_build.py hw/photo/output
```

- [XSim 记录](evidence/xlap-rtl.txt) 包含 IP 的 32 个组合、59 个整核用例、16 个课堂程序、16 个原有灰度图用例。整核测试覆盖双源前送、两路加载停顿、分支冲刷、ALU 与 SW 依赖、写 x0 和非法 funct 字段。用独立整数卷积计算爱心、全黑、单点、实心方块、宠物的参考答案。
- 可选浏览器回归使用 Node、Playwright 和 Edge，执行 `node tests/xlap-ui.cjs`。它启用临时本机服务，模拟板端协议，不占用串口。
- 已建过的工程不会自动复用。新建干净副本，避免打包目录和旧 BD 混用。生成物在 `hw/photo/output`，将同批 BIT、LTX、XSA、PS 初始化脚本和报告一起交付。执行 `python tests/check_photo_build.py` 可验证仓库内 `board/photo` 的配套关系。
- 原硬件包保留在基线提交 `658b0b3`。板端测试请记录输入、预测开关、周期、退休数、停顿、x12、DMEM[80] 和 ILA 波形。离线模拟、协议替身和 RTL 均不能代替板端实测。
