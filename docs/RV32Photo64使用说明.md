# Zybo Z7-10 四档照片实验台 · C 组独立版 RV3

## 第一次上板

1. 解压到短英文路径。断电时确认 JP5 为 JTAG。只连一块 Zybo Z7-10，接 PROG/UART 数据线，上电。关闭占用目标的调试会话和串口终端。
2. 双击 Program.cmd，确认后临时下载。会重置当前板上程序，不写 Flash。脚本使用本机 F 盘 Vitis 2025.2 路径，其他电脑请调整。断电后需要重新下载。
3. 运行 Live.cmd，需 Python 3 和 pyserial。浏览器打开 http://127.0.0.1:8765/ ，确认“实板在线”。服务已启动时直接刷新，不要重复运行。RV2 网页和旧固件不能混用。无板可打开 Live.html 模拟。
4. 刚上电只有 8 档心形。点“坐姿猫示例”，范围 100、阈值 219，暗部为前景。选 64×64，点“载入并运行”。网页同时发送四档二值图，切档不用重传。重新载入会覆盖各档手工编辑。恢复心形会把 8 档换成心形。
5. 浏览器裁剪、缩小和二值化，外圈留黑。板上 RISC-V 检查每个亮点的上下左右，只要存在暗邻居就保留。网页用实板回读输入独立算参考轮廓，逐位比较。阈值附近的点可能因浏览器重采样而不同，如预览不匹配，按需重新载入。

## 当场展示

从调试页开始，按 SW3 至 SW0 拨 0011，按 BTN3 进入黄灯配置。每次短按 BTN2 并松开，依次选下一档，切换时清除上次运行状态。保持 SW1、SW0 为 1。

|配置灯|尺寸|回读组数|基础循环|调度|展开|调度＋展开|
|---|---:|---:|---:|---:|---:|---:|
|LD0|8×8|16|1289|1225|1193|1161|
|LD1|16×16|64|5129|4873|4745|4617|
|LD2|32×32|256|20489|19465|18953|18441|
|LD3|64×64|1024|81929|77833|75785|73737|

- SW3、SW2 为 00、01、10、11 时分别选表中四种执行方式。第一次按 BTN0 载入并回到调试页，第二次按 BTN0 执行。白灯表示完成，正确性看网页校验。再按 BTN3 回配置。
- 从 8 档开始每档跑一次，最后点“放大对照”和“叠加在照片上”，观察猫耳和前爪。64 档像素数是 8 档的 64 倍。再从调试页拨 1111，按 BTN3、BTN0、BTN0，比较同尺寸两种程序相差 8192 拍。周期不含网页和串口传输时间。
- 调试页 BTN2 单步，BTN1 暂停，BTN0 继续。全速很快，建议载入后直接单步。0000 加 BTN3 重置短程序，运行后 x12 应为 84。
- 调试页拨 0010 加 BTN3 进入青色回读页，BTN0 下一组、BTN1 上一组、BTN2 回起点，LD3 到 LD0 显示连续四点。拨 0001 加 BTN3 是紫色绘图页，BTN0 写四位并前进，BTN1 后退，BTN2 清空当前档。两页均按 BTN3 返回。

## 队友接入

8、16 档是独立兼容程序，未合并队友实现。未改共享 rv32_pipeline.v。hw/panel.v 内 size[1:0] 从 00 到 11 依次对应四档，和优化模式 mode_req 分开。合并时可在 size 为 0、1 的分支接入队友模块，需对齐启动、完成、结果有效和周期计数口径。输入按行，每四点一组，高位在前，组偏移 0、16、80、336。64 档读取字节地址 0 至 4095，上下偏移 ±64，越界读零。16 及以上向 0x54 依次写出结果位。

photo.js 生成 680 字节图像数据。包头 A5 5C，依次追加数据、控制字节、数据和控制的异或值。控制位 4..3 选尺寸，2 自动运行，1..0 选程序。bridge.py 转发，hw/uart.c 经 AXI GPIO 暂存后切换。live.js 解析 RV3 状态字最低两位。

## 复测

实板记录.json 保存 16 组及一次基准复跑。key-frame.txt 是实体 BTN3、BTN2 后的回读。其余按键组合见 hw/tb64.sv 和 xsim.log。安装 Playwright 和 Edge 后执行 node photo-test.cjs --board 会覆盖板上照片，去掉 --board 为离线测试。实测截图记录当次采样，最后的预览同步调整另做了只读实板检查与离线回归。

- 用 python build.py 重建 Live.html。Vivado 在独立空英文路径执行 vivado -mode batch -source F:/RV32Photo64/hw/build.tcl。ARM 在本目录执行 arm-none-eabi-gcc -mcpu=cortex-a9 -marm -mfloat-abi=soft -ffreestanding -fno-builtin -nostdlib -Os hw/start.S hw/uart.c -Wl,-T,hw/io.ld -o live.elf。使用匹配的 bit、XSA、ps7_init.tcl、ELF。PS 使用片上 OCM，预设的 DDR DQS 警告未消除，未测试外部 DDR。

- 坐姿猫原图 [EUR cat transparent.png](https://commons.wikimedia.org/wiki/File:EUR_cat_transparent.png) 由 Heikki Siltala / catza.net 拍摄，YukiKoKo 去背。照片及其缩小、二值化、轮廓衍生图按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 共享，原 PNG 未改。另一张测试照 Chelsea 来自 scikit-image，Stefan van der Walt，CC0。