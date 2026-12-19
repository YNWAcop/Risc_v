# 统一单模式硬件工程创建脚本（Vivado 2025.2）
# 同一 Bitstream 内同时集成：
#   M00_AXI (0x42C00000): axi_uartlite_0 <-> fpga_top_dynamic_0 (A+B 在线汇编 / 动态分支预测 / Vivado ILA)
#   M01_AXI (0x41200000): axi_gpio_0     <-> panel_0            (C 组实体按键单步 / LED+RGB / 64x64 四档分辨率)
if {[version -short] ne "2025.2"} { error "Use Vivado 2025.2 for this script." }
set kit_dir [file normalize [file dirname [info script]]]
if {[regexp {[^\x00-\x7f]|\s} $kit_dir]} { error "Copy hw directory to a short ASCII path without spaces before running." }
set hw_dir [file dirname $kit_dir]
set project_dir [file join $kit_dir vivado_proj]
if {[file exists $project_dir]} { error "Output directory exists: $project_dir" }

create_project riscv_unified $project_dir -part xc7z010clg400-1
add_files [list \
    [file join $hw_dir core rv32_pipeline.v] \
    [file join $hw_dir serial_top riscvsingle_dynamic_load.v] \
    [file join $hw_dir panel64_top panel.v] \
]
update_compile_order -fileset sources_1

create_bd_design design_1

# 1. Zynq PS7 (50MHz FCLK_CLK0, UART1 on MIO 48..49)
create_bd_cell -type ip -vlnv xilinx.com:ip:processing_system7:5.5 processing_system7_0
set preset {}
source [file join $hw_dir shared preset.tcl]
set_property -dict $preset [get_bd_cells processing_system7_0]
apply_bd_automation -rule xilinx.com:bd_rule:processing_system7 \
    -config {make_external "FIXED_IO, DDR" apply_board_preset "0" Master "Disable" Slave "Disable"} \
    [get_bd_cells processing_system7_0]
set_property -dict [list \
    CONFIG.PCW_USE_M_AXI_GP0 {1} \
    CONFIG.PCW_EN_CLK0_PORT {1} \
    CONFIG.PCW_FPGA0_PERIPHERAL_FREQMHZ {50} \
    CONFIG.PCW_UART1_PERIPHERAL_ENABLE {1} \
    CONFIG.PCW_UART1_UART1_IO {MIO 48 .. 49} \
] [get_bd_cells processing_system7_0]

# 2. AXI Interconnect (1 Master -> 2 Slaves: UARTLite + Panel64 GPIO)
create_bd_cell -type ip -vlnv xilinx.com:ip:axi_interconnect:2.1 ps7_0_axi_periph
set_property -dict [list CONFIG.NUM_SI {1} CONFIG.NUM_MI {2}] [get_bd_cells ps7_0_axi_periph]

# 3. 复位管理
create_bd_cell -type ip -vlnv xilinx.com:ip:proc_sys_reset:5.0 rst_ps7_0_50M
set_property -dict [list CONFIG.C_EXT_RESET_HIGH {0} CONFIG.C_AUX_RESET_HIGH {1}] [get_bd_cells rst_ps7_0_50M]
create_bd_cell -type ip -vlnv xilinx.com:ip:xlconstant:1.1 const_one
set_property CONFIG.CONST_VAL {1} [get_bd_cells const_one]
create_bd_cell -type ip -vlnv xilinx.com:ip:xlconstant:1.1 const_zero
set_property CONFIG.CONST_VAL {0} [get_bd_cells const_zero]

# 4. 目标通道 A+B: AXI UART Lite (0x42C00000) <-> fpga_top_dynamic_0
create_bd_cell -type ip -vlnv xilinx.com:ip:axi_uartlite:2.0 axi_uartlite_0
set_property -dict [list CONFIG.C_BAUDRATE {115200} CONFIG.C_DATA_BITS {8} CONFIG.C_USE_PARITY {0}] [get_bd_cells axi_uartlite_0]
create_bd_cell -type module -reference fpga_top_dynamic fpga_top_dynamic_0

# 5. 目标通道 C: AXI GPIO (0x41200000, Dual 32-in / 16-out) <-> panel_0 (实体按键/拨码/LED/RGB + 64x64)
create_bd_cell -type ip -vlnv xilinx.com:ip:axi_gpio:2.0 panel_gpio_0
set_property -dict [list \
    CONFIG.C_IS_DUAL {1} \
    CONFIG.C_GPIO_WIDTH {32} CONFIG.C_ALL_INPUTS {1} \
    CONFIG.C_GPIO2_WIDTH {16} CONFIG.C_ALL_OUTPUTS_2 {1} \
] [get_bd_cells panel_gpio_0]
create_bd_cell -type module -reference panel panel_0

# 6. 总线、时钟与复位连接
connect_bd_intf_net [get_bd_intf_pins processing_system7_0/M_AXI_GP0] [get_bd_intf_pins ps7_0_axi_periph/S00_AXI]
connect_bd_intf_net [get_bd_intf_pins ps7_0_axi_periph/M00_AXI] [get_bd_intf_pins axi_uartlite_0/S_AXI]
connect_bd_intf_net [get_bd_intf_pins ps7_0_axi_periph/M01_AXI] [get_bd_intf_pins panel_gpio_0/S_AXI]

connect_bd_net [get_bd_pins processing_system7_0/FCLK_CLK0] \
    [get_bd_pins processing_system7_0/M_AXI_GP0_ACLK] \
    [get_bd_pins ps7_0_axi_periph/ACLK] \
    [get_bd_pins ps7_0_axi_periph/S00_ACLK] \
    [get_bd_pins ps7_0_axi_periph/M00_ACLK] \
    [get_bd_pins ps7_0_axi_periph/M01_ACLK] \
    [get_bd_pins axi_uartlite_0/s_axi_aclk] \
    [get_bd_pins panel_gpio_0/s_axi_aclk] \
    [get_bd_pins rst_ps7_0_50M/slowest_sync_clk] \
    [get_bd_pins fpga_top_dynamic_0/sys_clk] \
    [get_bd_pins panel_0/clk]

connect_bd_net [get_bd_pins processing_system7_0/FCLK_RESET0_N] [get_bd_pins rst_ps7_0_50M/ext_reset_in]
connect_bd_net [get_bd_pins const_one/dout] [get_bd_pins rst_ps7_0_50M/dcm_locked]
connect_bd_net [get_bd_pins const_zero/dout] [get_bd_pins rst_ps7_0_50M/aux_reset_in] [get_bd_pins rst_ps7_0_50M/mb_debug_sys_rst]

connect_bd_net [get_bd_pins rst_ps7_0_50M/interconnect_aresetn] [get_bd_pins ps7_0_axi_periph/ARESETN]
connect_bd_net [get_bd_pins rst_ps7_0_50M/peripheral_aresetn] \
    [get_bd_pins ps7_0_axi_periph/S00_ARESETN] \
    [get_bd_pins ps7_0_axi_periph/M00_ARESETN] \
    [get_bd_pins ps7_0_axi_periph/M01_ARESETN] \
    [get_bd_pins axi_uartlite_0/s_axi_aresetn] \
    [get_bd_pins panel_gpio_0/s_axi_aresetn] \
    [get_bd_pins fpga_top_dynamic_0/key]
connect_bd_net [get_bd_pins rst_ps7_0_50M/peripheral_reset] [get_bd_pins panel_0/reset]

# 7. 模块信号与外部板载引脚连接
connect_bd_net [get_bd_pins axi_uartlite_0/tx] [get_bd_pins fpga_top_dynamic_0/uart_rx]
connect_bd_net [get_bd_pins fpga_top_dynamic_0/uart_tx] [get_bd_pins axi_uartlite_0/rx]
connect_bd_net [get_bd_pins panel_gpio_0/gpio2_io_o] [get_bd_pins panel_0/sel]
connect_bd_net [get_bd_pins panel_gpio_0/gpio_io_i] [get_bd_pins panel_0/monitor]

foreach {name dir} {btn I sw I led O} {
    connect_bd_net [create_bd_port -dir $dir -from 3 -to 0 $name] [get_bd_pins panel_0/$name]
}
foreach name {led6_r led6_g led6_b} {
    connect_bd_net [create_bd_port -dir O $name] [get_bd_pins panel_0/$name]
}

# 8. 地址映射
assign_bd_address -offset 0x42C00000 -range 64K -target_address_space [get_bd_addr_spaces processing_system7_0/Data] [get_bd_addr_segs axi_uartlite_0/S_AXI/Reg]
assign_bd_address -offset 0x41200000 -range 64K -target_address_space [get_bd_addr_spaces processing_system7_0/Data] [get_bd_addr_segs panel_gpio_0/S_AXI/Reg]

validate_bd_design
save_bd_design
set_property synth_checkpoint_mode None [get_files design_1.bd]
generate_target all [get_files design_1.bd]
set wrappers [make_wrapper -files [get_files design_1.bd] -top]
add_files -norecurse [list {*}$wrappers]
set_property top design_1_wrapper [current_fileset]
update_compile_order -fileset sources_1

# 9. 约束：同时加载 Zybo Z7-10 全部外设引脚约束 + Vivado ILA 调试约束
add_files -fileset constrs_1 [list \
    [file join $hw_dir panel64_top pins.xdc] \
    [file join $hw_dir serial_top riscv_ila.xdc] \
]

puts "UNIFIED_HARDWARE_PROJECT_READY=$project_dir/riscv_unified.xpr"
