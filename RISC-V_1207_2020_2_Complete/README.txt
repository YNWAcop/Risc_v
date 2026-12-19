RISC-V 1207 完整工程 · Vivado / Vitis 2020.2
目标板为 Zybo Z7-10（xc7z010clg400-1）。建议把整个文件夹复制到短英文路径后使用，例如 D:/FPGA/RISC-V_1207_2020_2_Complete。

一、Vivado 中查看或修改 PL
1. 在 Vivado 2020.2 打开 PL_Vivado/hw_2020_2/riscv_pipeline_2020.xpr。
2. 点击 Open Block Design 查看 design_1。PL 源码为 PL_Vivado/src/rv32_pipeline.v（五级 CPU）和
   PL_Vivado/src/riscvsingle_dynamic_load.v（UART 加载器、IMEM/DMEM 与回读接口）。
3. riscv_ila.xdc 配置 ILA。PS 外部复位低有效，未用的辅助复位设为高有效并接地。
4. 若修改硬件，在 Vivado Tcl Console 进入 PL_Vivado，执行 source build_hardware.tcl。
   重建文件导出到 PL_Vivado/output。用于上板和调试的 .bit、.ltx、XSA 和 PS 初始化脚本应配套使用。
   新电脑需要 Vivado 2020.2 的 Zynq-7000 和 Digilent Zybo Z7-10 板卡支持。

二、Vitis 中查看或修改 PS
1. 工程组位于 PS_Vitis/vitis_ws，包含 riscv_platform、riscv_ps_app_system 和 riscv_1207_app。
   PS 项目的真实入口是 PS_Vitis/vitis_ws/riscv_1207_app/src/helloworld.c。
2. 第一次解压或移动文件夹后，在包的根目录用 PowerShell 更新平台关联。
   .\PS_Vitis\prepare_vitis.ps1 -VitisRoot 'D:\Xilinx\Vitis\2020.2'
   VitisRoot 改成该电脑上 Vitis 2020.2 的安装目录。
3. 用 Vitis 2020.2 打开 PS_Vitis/vitis_ws。若 Explorer 尚未显示工程，选择
   File > Import > Eclipse workspace or zip file，选择该目录并导入全部三个项目。
   选择全部项目时，将 Copy projects into workspace 留空，以使用包内位置。
4. 源码可从 riscv_1207_app 的 Debug 配置构建。也可以在包根目录运行以下脚本，用同包的 2020.2 BSP 编译。
   .\PS_Vitis\build_application.ps1 -VitisRoot 'D:\Xilinx\Vitis\2020.2'
   生成文件位于 PS_Vitis/vitis_ws/riscv_1207_app/Debug/riscv_1207_app.elf。
   若从新 XSA 重建 BSP，使用 PS_Vitis/build_platform.tcl，并向 XSCT 传入新工作区路径及 XSA 路径。

三、直接上板和抓波形
1. 根目录 output/ 存放同组实板验证文件。板卡设为 JTAG，接 J12 / PROG UART。
   打开板卡对应的 COM 口，设为 115200、8N1、无流控。
2. 在 2020.2 的 XSCT 提示符执行以下命令，路径改成实际解压位置。
   source {D:/FPGA/RISC-V_1207_2020_2_Complete/output/start_1207.tcl}
   脚本会重启板上程序、写入 FPGA 并下载 ELF。
3. 串口出现 PL ready. 后逐个发送 14、5、3、4、6、15、4，每个数字带回车换行。
   实板用例为 ADD(3,4) 和 SUB(15,4)，回读 x12 = 7、DMEM[0x04] = 11，均为 PASS。
4. 抓 ILA 时在 Vivado Hardware Manager 载入根目录 output/debug_nets.ltx，使用 dbg_valid == 10000（二进制）触发。
   采样深度为 1024，触发位置为 512。看到 Waiting for Trigger 再发上述用例。
5. timing_summary.rpt 对应已上板位流。50 MHz 下 WNS = 5.167 ns，WHS = 0.012 ns。
