create_bd_cell -type ip -vlnv xilinx.com:ip:axi_gpio:2.0 board_gpio
set_property -dict [list CONFIG.C_IS_DUAL 1 CONFIG.C_GPIO_WIDTH 8 CONFIG.C_ALL_INPUTS 1 CONFIG.C_GPIO2_WIDTH 4 CONFIG.C_ALL_OUTPUTS_2 1 CONFIG.C_DOUT_DEFAULT_2 0x00000000] [get_bd_cells board_gpio]
connect_bd_intf_net [get_bd_intf_pins ps7_0_axi_periph/M01_AXI] [get_bd_intf_pins board_gpio/S_AXI]
connect_bd_net [get_bd_pins processing_system7_0/FCLK_CLK0] [get_bd_pins ps7_0_axi_periph/M01_ACLK] [get_bd_pins board_gpio/s_axi_aclk]
connect_bd_net [get_bd_pins rst_ps7_0_50M/peripheral_aresetn] [get_bd_pins ps7_0_axi_periph/M01_ARESETN] [get_bd_pins board_gpio/s_axi_aresetn]
create_bd_cell -type ip -vlnv xilinx.com:ip:xlconcat:2.1 board_in
set_property -dict [list CONFIG.NUM_PORTS 2 CONFIG.IN0_WIDTH 4 CONFIG.IN1_WIDTH 4] [get_bd_cells board_in]
foreach {port number} {btn 0 sw 1} {
 connect_bd_net [create_bd_port -dir I -from 3 -to 0 $port] [get_bd_pins board_in/In$number]
}
connect_bd_net [get_bd_pins board_in/dout] [get_bd_pins board_gpio/gpio_io_i]
connect_bd_net [create_bd_port -dir O -from 3 -to 0 led] [get_bd_pins board_gpio/gpio2_io_o]
assign_bd_address -offset 0x41200000 -range 64K -target_address_space [get_bd_addr_spaces processing_system7_0/Data] [get_bd_addr_segs board_gpio/S_AXI/Reg]
add_files -fileset constrs_1 [file join $kit_dir peripherals pins.xdc]
