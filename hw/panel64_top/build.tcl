set kit_dir [file dirname [file normalize [info script]]]
set hw_dir [file dirname $kit_dir]
create_project live ./project -part xc7z010clg400-1
add_files [list $kit_dir/panel.v $hw_dir/core/rv32_pipeline.v]
update_compile_order -fileset sources_1
create_bd_design design_1
create_bd_cell -type ip -vlnv xilinx.com:ip:processing_system7:5.5 ps
set preset {}
source $hw_dir/shared/preset.tcl
set_property -dict $preset [get_bd_cells ps]
apply_bd_automation -rule xilinx.com:bd_rule:processing_system7 -config {make_external "FIXED_IO, DDR" apply_board_preset "0" Master "Disable" Slave "Disable"} [get_bd_cells ps]
set_property -dict [list CONFIG.PCW_USE_M_AXI_GP0 1 CONFIG.PCW_EN_CLK0_PORT 1 CONFIG.PCW_FPGA0_PERIPHERAL_FREQMHZ 50 CONFIG.PCW_UART1_PERIPHERAL_ENABLE 1 CONFIG.PCW_UART1_UART1_IO {MIO 48 .. 49}] [get_bd_cells ps]
create_bd_cell -type ip -vlnv xilinx.com:ip:axi_gpio:2.0 gpio
set_property -dict [list CONFIG.C_IS_DUAL 1 CONFIG.C_GPIO_WIDTH 32 CONFIG.C_ALL_INPUTS 1 CONFIG.C_GPIO2_WIDTH 16 CONFIG.C_ALL_OUTPUTS_2 1] [get_bd_cells gpio]
create_bd_cell -type ip -vlnv xilinx.com:ip:axi_protocol_converter:2.1 conv
create_bd_cell -type ip -vlnv xilinx.com:ip:proc_sys_reset:5.0 rst
create_bd_cell -type module -reference panel ui
connect_bd_intf_net [get_bd_intf_pins ps/M_AXI_GP0] [get_bd_intf_pins conv/S_AXI]
connect_bd_intf_net [get_bd_intf_pins conv/M_AXI] [get_bd_intf_pins gpio/S_AXI]
foreach pin {ps/M_AXI_GP0_ACLK conv/aclk gpio/s_axi_aclk rst/slowest_sync_clk ui/clk} {
 connect_bd_net [get_bd_pins ps/FCLK_CLK0] [get_bd_pins $pin]
}
connect_bd_net [get_bd_pins ps/FCLK_RESET0_N] [get_bd_pins rst/ext_reset_in]
connect_bd_net [get_bd_pins rst/peripheral_aresetn] [get_bd_pins conv/aresetn] [get_bd_pins gpio/s_axi_aresetn]
connect_bd_net [get_bd_pins rst/peripheral_reset] [get_bd_pins ui/reset]
connect_bd_net [get_bd_pins gpio/gpio2_io_o] [get_bd_pins ui/sel]
connect_bd_net [get_bd_pins gpio/gpio_io_i] [get_bd_pins ui/monitor]
foreach {name dir} {btn I sw I led O} {
 connect_bd_net [create_bd_port -dir $dir -from 3 -to 0 $name] [get_bd_pins ui/$name]
}
foreach name {led6_r led6_g led6_b} {
 connect_bd_net [create_bd_port -dir O $name] [get_bd_pins ui/$name]
}
assign_bd_address -offset 0x41200000 -range 64K -target_address_space [get_bd_addr_spaces ps/Data] [get_bd_addr_segs gpio/S_AXI/Reg]
validate_bd_design
save_bd_design
set_property synth_checkpoint_mode None [get_files design_1.bd]
generate_target all [get_files design_1.bd]
add_files -norecurse [make_wrapper -files [get_files design_1.bd] -top]
set_property top design_1_wrapper [current_fileset]
add_files -fileset constrs_1 [list $kit_dir/pins.xdc]
update_compile_order -fileset sources_1
launch_runs synth_1 -jobs 4
wait_on_run synth_1
launch_runs impl_1 -to_step write_bitstream -jobs 4
wait_on_run impl_1
open_run impl_1
report_timing_summary -file timing.rpt
file copy project/live.runs/impl_1/design_1_wrapper.bit live.bit
file copy project/live.gen/sources_1/bd/design_1/ip/design_1_ps_0/ps7_init.tcl ps7_init.tcl
write_hw_platform -fixed -include_bit -force -file live.xsa
