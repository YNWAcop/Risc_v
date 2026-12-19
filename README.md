# 单核 RV32 照片卷积实验台

本分支以照片卷积为主线。一个 AXI GPIO 从设备（0x41200000，两个 32 位通道分别用于命令和回读）、一个 photo_0、一个 rv32_pipeline 实例。板载按键和网页操作共享这一个核和同一套 ILA。PS UART1 仍负责电脑串口。旧版双核源文件作为历史参考保留，未加入 hw/photo 的 BD。不要使用旧版 board/unified、旧 HTML 或旧版演示步骤。

## Zybo Z7-10 快速操作

1. 断电确认 JP5 选 JTAG、JP6 选 USB，SW3..0 设 0000，用数据线接 J12 PROG UART，开电源。关闭其他串口程序并断开 Hardware Manager 的旧连接。
2. 在本目录双击 Run-Board.cmd，按任意键。看到 PHOTO_SINGLE_CORE_RUNNING=OK 后退出下载窗口。脚本使用 Vitis 2025.2 的 XSCT 和 board/photo 目录中配套的 BIT、XSA、PS 初始化脚本、ELF。只进行临时 JTAG 下载，断电后重做。
3. 双击 Run-Web.cmd，保持黑色窗口运行。在浏览器打开 http://127.0.0.1:8765/ 。需要 Python 3.10 和 pyserial。缺失时用 python -m pip install pyserial。只能接一块匹配 0403:6010 的板子。若提示端口占用，关闭原 bridge.py 和串口助手。无板可执行 Run-Web.cmd --preview 试用导入和编译，不能导出假结果。
4. 导入 JPG、PNG、WebP 或使用猫咪示例。照片居中裁正方形，在浏览器转成 64×64 灰度，PS 按程序的边长用像素中心采样，边缘补零。照片只经本机服务发送给板端。右侧程序可直接编辑，第一行 .equ N, 32 改为 .equ N, 64，第二行 .equ LIMIT, 48 为阈值（建议 0～2040）。点“编译并发送到开发板”。等待显示已回读 4096 像素，再导出 64×64 的灰度 PNG。预览尺寸和最终回读分开显示。
5. 保持同图、同程序，只切换静态顺序取指与动态 BHT + BTB，分别运行一次，比较两次输出和误判。板端末 32 拍红色表示预测失败。每次加载清空预测器学习状态。
6. “查看机器码”会列出全部指令，可以复制后覆盖编辑区再运行。“恢复示例”还原模板。图片发送期间及结果回传期间请等界面刷新后再操作按键。

## 手动控制

在网页选“手动控制”，选择汇编初始边长 8、16、32、64 之一，点击下发。停在蓝色调试页，BTN0 运行或重跑、BTN1 暂停、BTN2 单步、BTN3 按 SW1:0 进入下表页面。连续运行仅几毫秒，观察单步请在开始前按 BTN2。普通灯从 LD3 至 LD0 为改向、停顿、前递、完成，红色表示输出地址异常或超时。

| SW1:0 | 页面 | 如何操作 |
|---|---|---|
| 00 | 调试 | BTN3 重新装载并停住 |
| 01 | 紫色手绘 | BTN2 清空，SW3..0 定义 4 个黑白像素，BTN0 写入并前进，BTN1 后退，BTN3 保存返回，BTN0 运行 |
| 10 | 青色回读 | 运行完成后查看每组 4 个输出像素，BTN0 下一组，BTN1 上一组，BTN2 回起点，BTN3 返回 |
| 11 | 黄色配置 | 进入时 SW3:2 依次 00/01/10/11 选 8/16/32/64，BTN2 轮换，BTN0 装载返回，再按 BTN0 运行 |

配置页从上传照片重新采样，会覆盖当前手绘。手动模式只改首条指令的 N 立即数，保留其余程序；网页显示本次板端边长。切回汇编控制请重新下发。手绘只保留当前尺寸。拨码原来的循环优化选择已改为选择分辨率。

## 计算与信号

完整的 38 条程序见 web/photo/kernel.s。第一条必须编码为 addi x12,x0,N，汇编模式 N 为 8～64 的整数，允许其他非预设尺寸。IMEM 最多 64 条。照片专用存储接口读取使用 LBU，输入地址 0，行距 66，首像素地址 67。用中间像素乘 8 减八邻域之和，绝对值大于 LIMIT 写 255，否则写 0。SB 必须从 0x2000 开始连续输出 N² 个字节，x12 最终保持 N。界面检查写入计数和状态。无效程序最长运行 200 万拍。此数据接口不提供旧版通用 LW/SW 菜单。

Vivado 2025.2 打开 Hardware Manager → Open Target → Auto Connect。选 xc7z010_1，Probes file 指定 board/photo/debug_nets.ltx，Refresh Device。不要再次 Program Device。打开 hw_ila_1，以 dbg_valid == 10（Hex）触发取指，或 dbg_predict == XXXX1XXX（二进制）触发误判。采样深度 1024，触发点建议 128。先 Run Trigger 再网页运行。dbg_predict[7:6] 为更新前计数器，[5] 停顿，[4] 重定向，[3] 方向误判，[2] 实际跳，[1] ID 预测跳，[0] 条件分支已判定。仅在 bit0 为 1 时解释该分支的方向。静态模式忽略学习结果。ILA 的单次窗口只能展示局部，整图看计数器。

## 复测

- Vivado 2025.2 生成的实现时序 WNS +0.717 ns，WHS +0.007 ns。沿用板卡 PS 预设，生成时有 DDR DQS 负走线延迟警告，ARM 固件和栈使用 OCM，图片数据位于 PL。未验证实板。
- PowerShell 运行 ./tests/photo.ps1（需要 Node、Vivado），另运行 python tests/photo_protocol.py。XSim 逐像素测试结果见 tests/photo-results.txt。image=1 是用浏览器从仓库中 chelsea.png 采样的真实照片。tests/cat64-rtl.hex 是仿真输出，每行一像素。以下为仿真，串口传输时间不计入 CPU 周期。

| 边长 | 分支数 | 静态周期 / 误判 | 动态周期 / 误判 |
|---|---:|---:|---:|
| 8 | 72 | 1977 / 63 | 1924 / 11 |
| 16 | 272 | 7785 / 255 | 7548 / 19 |
| 32 | 1056 | 30921 / 1023 | 29932 / 35 |
| 64 | 4160 | 123273 / 4095 | 119244 / 67 |

重建请在无空格英文路径下用 Vivado Tcl Console 执行 source {完整路径/hw/photo/build_hardware.tcl}。将 hw/photo/output 中的 BIT、LTX、XSA、ps7_init.tcl 一起复制进 board/photo。运行 sw/photo/build.cmd 生成 ARM ELF。原来的 PS 控制程序、启动协议与本版不兼容。
