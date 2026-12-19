set p [file dirname [file normalize [info script]]]
read_verilog [list $p/../src/rv32_pipeline.v $p/panel.v $p/standalone.v]
read_xdc $p/pins.xdc
read_xdc $p/standalone.xdc
synth_design -top standalone -part xc7z010clg400-1
opt_design
place_design
route_design
report_timing_summary -file panel_timing.rpt
report_utilization -file panel_area.rpt
if {[get_property SLACK [get_timing_paths -max_paths 1]] < 0} {error "Setup failure"}
write_bitstream -force panel.bit
