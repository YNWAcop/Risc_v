# Run in a fresh Vivado 2020.2 session: source {D:/FPGA/riscv_2020_2_starter/create_hardware.tcl}
# Creates a new project only. Does not synthesize, program hardware, or alter the handoff.
if {[version -short] ne "2020.2"} { error "Use Vivado 2020.2 for this script." }
set kit_dir [file normalize [file dirname [info script]]]
if {[regexp {[^\x00-\x7f]|\s} $kit_dir]} { error "Copy this starter kit to a short ASCII path without spaces, for example D:/FPGA/riscv_2020_2_starter, before running it." }
set project_dir [file join $kit_dir hw_2020_2]
if {[file exists $project_dir]} { error "Output directory exists. Use the existing project or copy this kit to a new location." }
set board [lindex [get_board_parts -quiet digilentinc.com:zybo-z7-10:part0:*] end]
if {$board eq ""} { error "Install the Digilent Zybo Z7-10 board files first." }
create_project riscv_pipeline_2020 $project_dir -part xc7z010clg400-1
set_property board_part $board [current_project]
add_files [list [file join $kit_dir src riscvsingle_dynamic_load.v] [file join $kit_dir src rv32_pipeline.v]]
update_compile_order -fileset sources_1
create_bd_design design_1
create_bd_cell -type ip -vlnv xilinx.com:ip:processing_system7:5.5 processing_system7_0
apply_bd_automation -rule xilinx.com:bd_rule:processing_system7 -config {make_external "FIXED_IO, DDR" apply_board_preset "1" Master "Disable" Slave "Disable"} [get_bd_cells processing_system7_0]
set_property -dict [list CONFIG.PCW_USE_M_AXI_GP0 {1} CONFIG.PCW_EN_CLK0_PORT {1} CONFIG.PCW_FPGA0_PERIPHERAL_FREQMHZ {50} CONFIG.PCW_UART1_PERIPHERAL_ENABLE {1} CONFIG.PCW_UART1_UART1_IO {MIO 48 .. 49}] [get_bd_cells processing_system7_0]
create_bd_cell -type ip -vlnv xilinx.com:ip:axi_uartlite:2.0 axi_uartlite_0
set_property -dict [list CONFIG.C_BAUDRATE {115200} CONFIG.C_DATA_BITS {8} CONFIG.C_USE_PARITY {0}] [get_bd_cells axi_uartlite_0]
create_bd_cell -type ip -vlnv xilinx.com:ip:axi_interconnect:2.1 ps7_0_axi_periph
set_property -dict [list CONFIG.NUM_SI {1} CONFIG.NUM_MI {1}] [get_bd_cells ps7_0_axi_periph]
create_bd_cell -type ip -vlnv xilinx.com:ip:proc_sys_reset:5.0 rst_ps7_0_50M
# PS reset is active low. The unused active-high auxiliary input is tied low.
set_property -dict [list CONFIG.C_EXT_RESET_HIGH {0} CONFIG.C_AUX_RESET_HIGH {1}] [get_bd_cells rst_ps7_0_50M]
create_bd_cell -type ip -vlnv xilinx.com:ip:xlconstant:1.1 const_one
set_property CONFIG.CONST_VAL {1} [get_bd_cells const_one]
create_bd_cell -type ip -vlnv xilinx.com:ip:xlconstant:1.1 const_zero
set_property CONFIG.CONST_VAL {0} [get_bd_cells const_zero]
create_bd_cell -type module -reference fpga_top_dynamic fpga_top_dynamic_0
connect_bd_intf_net [get_bd_intf_pins processing_system7_0/M_AXI_GP0] [get_bd_intf_pins ps7_0_axi_periph/S00_AXI]
connect_bd_intf_net [get_bd_intf_pins ps7_0_axi_periph/M00_AXI] [get_bd_intf_pins axi_uartlite_0/S_AXI]
connect_bd_net [get_bd_pins processing_system7_0/FCLK_CLK0] [get_bd_pins processing_system7_0/M_AXI_GP0_ACLK] [get_bd_pins ps7_0_axi_periph/ACLK] [get_bd_pins ps7_0_axi_periph/S00_ACLK] [get_bd_pins ps7_0_axi_periph/M00_ACLK] [get_bd_pins axi_uartlite_0/s_axi_aclk] [get_bd_pins rst_ps7_0_50M/slowest_sync_clk] [get_bd_pins fpga_top_dynamic_0/sys_clk]
connect_bd_net [get_bd_pins processing_system7_0/FCLK_RESET0_N] [get_bd_pins rst_ps7_0_50M/ext_reset_in]
connect_bd_net [get_bd_pins const_one/dout] [get_bd_pins rst_ps7_0_50M/dcm_locked]
connect_bd_net [get_bd_pins const_zero/dout] [get_bd_pins rst_ps7_0_50M/aux_reset_in] [get_bd_pins rst_ps7_0_50M/mb_debug_sys_rst]
connect_bd_net [get_bd_pins rst_ps7_0_50M/interconnect_aresetn] [get_bd_pins ps7_0_axi_periph/ARESETN]
connect_bd_net [get_bd_pins rst_ps7_0_50M/peripheral_aresetn] [get_bd_pins ps7_0_axi_periph/S00_ARESETN] [get_bd_pins ps7_0_axi_periph/M00_ARESETN] [get_bd_pins axi_uartlite_0/s_axi_aresetn] [get_bd_pins fpga_top_dynamic_0/key]
connect_bd_net [get_bd_pins axi_uartlite_0/tx] [get_bd_pins fpga_top_dynamic_0/uart_rx]
connect_bd_net [get_bd_pins fpga_top_dynamic_0/uart_tx] [get_bd_pins axi_uartlite_0/rx]
assign_bd_address -offset 0x42C00000 -range 64K -target_address_space [get_bd_addr_spaces processing_system7_0/Data] [get_bd_addr_segs axi_uartlite_0/S_AXI/Reg]
validate_bd_design
if {[get_property CONFIG.C_AUX_RESET_HIGH [get_bd_cells rst_ps7_0_50M]] ne "1"} {
    error "The inactive auxiliary reset must remain active high."
}
save_bd_design
set_property synth_checkpoint_mode None [get_files design_1.bd]
generate_target all [get_files design_1.bd]
set wrappers [make_wrapper -files [get_files design_1.bd] -top]
add_files -norecurse [list {*}$wrappers]
set_property top design_1_wrapper [current_fileset]
update_compile_order -fileset sources_1
add_files -fileset constrs_1 [list [file join $kit_dir riscv_ila.xdc]]
puts "HARDWARE_PROJECT_READY=$project_dir/riscv_pipeline_2020.xpr"
puts "Next: Generate Bitstream, then File > Export > Export Hardware > Include bitstream."
