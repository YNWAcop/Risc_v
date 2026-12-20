create_debug_core u_ila_0 ila

set_property ALL_PROBE_SAME_MU true [get_debug_cores u_ila_0]

set_property ALL_PROBE_SAME_MU_CNT 1 [get_debug_cores u_ila_0]

set_property C_ADV_TRIGGER false [get_debug_cores u_ila_0]

set_property C_DATA_DEPTH 1024 [get_debug_cores u_ila_0]

set_property C_EN_STRG_QUAL false [get_debug_cores u_ila_0]

set_property C_INPUT_PIPE_STAGES 0 [get_debug_cores u_ila_0]

set_property C_TRIGIN_EN false [get_debug_cores u_ila_0]

set_property C_TRIGOUT_EN false [get_debug_cores u_ila_0]

set_property port_width 1 [get_debug_ports u_ila_0/clk]

connect_debug_port u_ila_0/clk [get_nets [list design_1_i/processing_system7_0/inst/FCLK_CLK0]]

set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe0]

set_property port_width 6 [get_debug_ports u_ila_0/probe0]

connect_debug_port u_ila_0/probe0 [get_nets [list {design_1_i/photo_0/inst/core/dbg_if[0]} {design_1_i/photo_0/inst/core/dbg_if[1]} {design_1_i/photo_0/inst/core/dbg_if[2]} {design_1_i/photo_0/inst/core/dbg_if[3]} {design_1_i/photo_0/inst/core/dbg_if[4]} {design_1_i/photo_0/inst/core/dbg_if[5]}]]

create_debug_port u_ila_0 probe

set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe1]

set_property port_width 6 [get_debug_ports u_ila_0/probe1]

connect_debug_port u_ila_0/probe1 [get_nets [list {design_1_i/photo_0/inst/core/dbg_wb[0]} {design_1_i/photo_0/inst/core/dbg_wb[1]} {design_1_i/photo_0/inst/core/dbg_wb[2]} {design_1_i/photo_0/inst/core/dbg_wb[3]} {design_1_i/photo_0/inst/core/dbg_wb[4]} {design_1_i/photo_0/inst/core/dbg_wb[5]}]]

create_debug_port u_ila_0 probe

set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe2]

set_property port_width 2 [get_debug_ports u_ila_0/probe2]

connect_debug_port u_ila_0/probe2 [get_nets [list {design_1_i/photo_0/inst/core/dbg_fwd_b[0]} {design_1_i/photo_0/inst/core/dbg_fwd_b[1]}]]

create_debug_port u_ila_0 probe

set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe3]

set_property port_width 32 [get_debug_ports u_ila_0/probe3]

connect_debug_port u_ila_0/probe3 [get_nets [list {design_1_i/photo_0/inst/core/dbg_alu[0]} {design_1_i/photo_0/inst/core/dbg_alu[1]} {design_1_i/photo_0/inst/core/dbg_alu[2]} {design_1_i/photo_0/inst/core/dbg_alu[3]} {design_1_i/photo_0/inst/core/dbg_alu[4]} {design_1_i/photo_0/inst/core/dbg_alu[5]} {design_1_i/photo_0/inst/core/dbg_alu[6]} {design_1_i/photo_0/inst/core/dbg_alu[7]} {design_1_i/photo_0/inst/core/dbg_alu[8]} {design_1_i/photo_0/inst/core/dbg_alu[9]} {design_1_i/photo_0/inst/core/dbg_alu[10]} {design_1_i/photo_0/inst/core/dbg_alu[11]} {design_1_i/photo_0/inst/core/dbg_alu[12]} {design_1_i/photo_0/inst/core/dbg_alu[13]} {design_1_i/photo_0/inst/core/dbg_alu[14]} {design_1_i/photo_0/inst/core/dbg_alu[15]} {design_1_i/photo_0/inst/core/dbg_alu[16]} {design_1_i/photo_0/inst/core/dbg_alu[17]} {design_1_i/photo_0/inst/core/dbg_alu[18]} {design_1_i/photo_0/inst/core/dbg_alu[19]} {design_1_i/photo_0/inst/core/dbg_alu[20]} {design_1_i/photo_0/inst/core/dbg_alu[21]} {design_1_i/photo_0/inst/core/dbg_alu[22]} {design_1_i/photo_0/inst/core/dbg_alu[23]} {design_1_i/photo_0/inst/core/dbg_alu[24]} {design_1_i/photo_0/inst/core/dbg_alu[25]} {design_1_i/photo_0/inst/core/dbg_alu[26]} {design_1_i/photo_0/inst/core/dbg_alu[27]} {design_1_i/photo_0/inst/core/dbg_alu[28]} {design_1_i/photo_0/inst/core/dbg_alu[29]} {design_1_i/photo_0/inst/core/dbg_alu[30]} {design_1_i/photo_0/inst/core/dbg_alu[31]}]]

create_debug_port u_ila_0 probe

set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe4]

set_property port_width 32 [get_debug_ports u_ila_0/probe4]

connect_debug_port u_ila_0/probe4 [get_nets [list {design_1_i/photo_0/inst/core/dbg_x12[0]} {design_1_i/photo_0/inst/core/dbg_x12[1]} {design_1_i/photo_0/inst/core/dbg_x12[2]} {design_1_i/photo_0/inst/core/dbg_x12[3]} {design_1_i/photo_0/inst/core/dbg_x12[4]} {design_1_i/photo_0/inst/core/dbg_x12[5]} {design_1_i/photo_0/inst/core/dbg_x12[6]} {design_1_i/photo_0/inst/core/dbg_x12[7]} {design_1_i/photo_0/inst/core/dbg_x12[8]} {design_1_i/photo_0/inst/core/dbg_x12[9]} {design_1_i/photo_0/inst/core/dbg_x12[10]} {design_1_i/photo_0/inst/core/dbg_x12[11]} {design_1_i/photo_0/inst/core/dbg_x12[12]} {design_1_i/photo_0/inst/core/dbg_x12[13]} {design_1_i/photo_0/inst/core/dbg_x12[14]} {design_1_i/photo_0/inst/core/dbg_x12[15]} {design_1_i/photo_0/inst/core/dbg_x12[16]} {design_1_i/photo_0/inst/core/dbg_x12[17]} {design_1_i/photo_0/inst/core/dbg_x12[18]} {design_1_i/photo_0/inst/core/dbg_x12[19]} {design_1_i/photo_0/inst/core/dbg_x12[20]} {design_1_i/photo_0/inst/core/dbg_x12[21]} {design_1_i/photo_0/inst/core/dbg_x12[22]} {design_1_i/photo_0/inst/core/dbg_x12[23]} {design_1_i/photo_0/inst/core/dbg_x12[24]} {design_1_i/photo_0/inst/core/dbg_x12[25]} {design_1_i/photo_0/inst/core/dbg_x12[26]} {design_1_i/photo_0/inst/core/dbg_x12[27]} {design_1_i/photo_0/inst/core/dbg_x12[28]} {design_1_i/photo_0/inst/core/dbg_x12[29]} {design_1_i/photo_0/inst/core/dbg_x12[30]} {design_1_i/photo_0/inst/core/dbg_x12[31]}]]

create_debug_port u_ila_0 probe

set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe5]

set_property port_width 6 [get_debug_ports u_ila_0/probe5]

connect_debug_port u_ila_0/probe5 [get_nets [list {design_1_i/photo_0/inst/core/dbg_id[0]} {design_1_i/photo_0/inst/core/dbg_id[1]} {design_1_i/photo_0/inst/core/dbg_id[2]} {design_1_i/photo_0/inst/core/dbg_id[3]} {design_1_i/photo_0/inst/core/dbg_id[4]} {design_1_i/photo_0/inst/core/dbg_id[5]}]]

create_debug_port u_ila_0 probe

set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe6]

set_property port_width 5 [get_debug_ports u_ila_0/probe6]

connect_debug_port u_ila_0/probe6 [get_nets [list {design_1_i/photo_0/inst/core/dbg_valid[0]} {design_1_i/photo_0/inst/core/dbg_valid[1]} {design_1_i/photo_0/inst/core/dbg_valid[2]} {design_1_i/photo_0/inst/core/dbg_valid[3]} {design_1_i/photo_0/inst/core/dbg_valid[4]}]]

create_debug_port u_ila_0 probe

set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe7]

set_property port_width 6 [get_debug_ports u_ila_0/probe7]

connect_debug_port u_ila_0/probe7 [get_nets [list {design_1_i/photo_0/inst/core/dbg_ex[0]} {design_1_i/photo_0/inst/core/dbg_ex[1]} {design_1_i/photo_0/inst/core/dbg_ex[2]} {design_1_i/photo_0/inst/core/dbg_ex[3]} {design_1_i/photo_0/inst/core/dbg_ex[4]} {design_1_i/photo_0/inst/core/dbg_ex[5]}]]

create_debug_port u_ila_0 probe

set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe8]

set_property port_width 6 [get_debug_ports u_ila_0/probe8]

connect_debug_port u_ila_0/probe8 [get_nets [list {design_1_i/photo_0/inst/core/dbg_mem[0]} {design_1_i/photo_0/inst/core/dbg_mem[1]} {design_1_i/photo_0/inst/core/dbg_mem[2]} {design_1_i/photo_0/inst/core/dbg_mem[3]} {design_1_i/photo_0/inst/core/dbg_mem[4]} {design_1_i/photo_0/inst/core/dbg_mem[5]}]]

create_debug_port u_ila_0 probe

set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe9]

set_property port_width 2 [get_debug_ports u_ila_0/probe9]

connect_debug_port u_ila_0/probe9 [get_nets [list {design_1_i/photo_0/inst/core/dbg_fwd_a[0]} {design_1_i/photo_0/inst/core/dbg_fwd_a[1]}]]

create_debug_port u_ila_0 probe

set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe10]

set_property port_width 1 [get_debug_ports u_ila_0/probe10]

connect_debug_port u_ila_0/probe10 [get_nets [list design_1_i/photo_0/inst/core/dbg_and_ex]]

set_property C_CLK_INPUT_FREQ_HZ 50000000 [get_debug_cores dbg_hub]

set_property C_ENABLE_CLK_DIVIDER false [get_debug_cores dbg_hub]

set_property C_USER_SCAN_CHAIN 1 [get_debug_cores dbg_hub]

connect_debug_port dbg_hub/clk [get_nets [list design_1_i/processing_system7_0/inst/FCLK_CLK0]]

create_debug_port u_ila_0 probe
set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe11]
set_property port_width 8 [get_debug_ports u_ila_0/probe11]
connect_debug_port u_ila_0/probe11 [get_nets [list {design_1_i/photo_0/inst/core/dbg_predict[0]} {design_1_i/photo_0/inst/core/dbg_predict[1]} {design_1_i/photo_0/inst/core/dbg_predict[2]} {design_1_i/photo_0/inst/core/dbg_predict[3]} {design_1_i/photo_0/inst/core/dbg_predict[4]} {design_1_i/photo_0/inst/core/dbg_predict[5]} {design_1_i/photo_0/inst/core/dbg_predict[6]} {design_1_i/photo_0/inst/core/dbg_predict[7]}]]



create_debug_port u_ila_0 probe
set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe12]
set_property port_width 1 [get_debug_ports u_ila_0/probe12]
connect_debug_port u_ila_0/probe12 [get_nets [list {design_1_i/photo_0/inst/core/dbg_xlap_ex}]]

create_debug_port u_ila_0 probe
set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe13]
set_property port_width 1 [get_debug_ports u_ila_0/probe13]
connect_debug_port u_ila_0/probe13 [get_nets [list {design_1_i/photo_0/inst/core/dbg_conv_center}]]

create_debug_port u_ila_0 probe
set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe14]
set_property port_width 4 [get_debug_ports u_ila_0/probe14]
connect_debug_port u_ila_0/probe14 [get_nets [list {design_1_i/photo_0/inst/core/dbg_conv_neighbors[0]} {design_1_i/photo_0/inst/core/dbg_conv_neighbors[1]} {design_1_i/photo_0/inst/core/dbg_conv_neighbors[2]} {design_1_i/photo_0/inst/core/dbg_conv_neighbors[3]}]]

create_debug_port u_ila_0 probe
set_property PROBE_TYPE DATA_AND_TRIGGER [get_debug_ports u_ila_0/probe15]
set_property port_width 1 [get_debug_ports u_ila_0/probe15]
connect_debug_port u_ila_0/probe15 [get_nets [list {design_1_i/photo_0/inst/core/dbg_conv_edge}]]
