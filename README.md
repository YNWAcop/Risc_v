# RV32 五级流水线与图像描边实验台

在 Zybo Z7-10 上运行自研 RISC-V 教学处理器。可以离线查看指令在五级流水线中的运行过程，也可以通过 USB 串口装载程序、获取板端结果并回放前 32 拍。

## 先试一次

下载仓库 ZIP，解压到短英文路径（例如 F:\RISC5）。用桌面版 Edge 或 Chrome 打开根目录的 HTML 文件。

| 入口 | 操作 | 核对结果 |
| --- | --- | --- |
| [RV32-Image.html](RV32-Image.html) | 打开图像描边，运行默认心形图 | 网页逐个核对 64 个轮廓像素 |
| [RV32-Lab.html](RV32-Lab.html) | 选择加载暂停实验 | x12 为 84，DMEM 地址 0 的值为 42 |

离线模式由浏览器模拟。实板操作请先连接 PROG UART，选择串口（115200、8N1），关闭占用该端口的串口助手。确认板卡为 JTAG 模式后运行 [Run-Board.cmd](Run-Board.cmd)。脚本经确认后复位板卡并下载程序，掉电后需要重新加载。看到 PL ready 和菜单提示后再发送实验。详见[操作说明](开始使用.md)。

如果脚本没有找到工具，可在同一个 CMD 窗口中执行以下命令，路径换成本机的 xsct.bat。

```bat
set "RV32_XSCT=F:\FPGA\Downloads\2025.2\Vitis\bin\xsct.bat"
Run-Board.cmd
```

## 工程导航

| 位置 | 内容 |
| --- | --- |
| [图像实验网页](ImageDemo/) | pixels.js 生成机器码，picture.js 绘图与核对，sim.js 模拟，protocol.js 串口通信 |
| [基础实验网页](智能芯片大作业/) | 基础实验源码、使用说明和串口回放 |
| [2025.2 硬件工程](Vivado_2025_2/hw_2025_2/riscv_pipeline_2025.xpr) | 主开发版本。打开后如提示缺少 IP 生成文件，先为 design_1 重新生成 Output Products |
| [RTL](Vivado_2025_2/src/) | rv32_pipeline.v 为流水线，riscvsingle_dynamic_load.v 包含装载控制与存储器等模块 |
| [上板文件](Vivado_2025_2/output/) | 配套 BIT、XSA、ELF、LTX 和初始化脚本 |
| [ARM 应用源码](RISC-V_1207_2020_2_Complete/PS_Vitis/vitis_ws/riscv_1207_app/src/helloworld.c) | 2025.2 交付包沿用原 ARM 程序。修改 C 后需要重新构建并更新 ELF |
| [2020.2 参考工程](RISC-V_1207_2020_2_Complete/) | 旧版硬件、Vitis 工作区及输出，使用 Run-Board-2020.cmd |

## 图像如何处理

网页把 8×8 二值像素编入初始化指令，通过菜单 1 装载。处理器循环计算中心像素的四倍减去上下左右四个邻点的和，结果大于零就标记为轮廓。输入位于 0x08～0x47，上下补零，左右保留黑边。网页拼接 DMEM[0x50] 和 x12 的两个 32 位结果，与软件参考图逐像素比较。

修改图像网页后，在仓库根目录运行以下 PowerShell 命令。

```powershell
python ImageDemo/build.py
Copy-Item ImageDemo/RV32-Image.html ./RV32-Image.html
```

## 三人协作建议

- A 维护流水线控制、分支预测和内核集成。
- B 维护自定义运算模块、图像算法和板级连接。
- SX 维护网页、PS 程序、串口命令与对照测试。

动态分支预测和 XDOT4 属于后续计划。修改协议前先约定命令、字节序、地址与响应长度。合并前用同一张心形图核对 64 个像素，分别记录仿真与实测结果。
