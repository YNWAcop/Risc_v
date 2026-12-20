set kit_dir [file normalize [file dirname [info script]]]
set project_file [file join $kit_dir vivado_proj riscv_unified.xpr]
if {![file exists $project_file]} {
    source [file join $kit_dir create_hardware.tcl]
} else {
    error "Use a clean hw tree to rebuild the packaged IP and BD. Found $project_file"
}
if {[get_property VLNV [get_bd_cells conv_ip_0]] ne "team.local:user:conv_ip:1.0"} {
    error "Incorrect or missing conv_ip_0"
}
launch_runs synth_1 -jobs 12
wait_on_run synth_1
if {[get_property PROGRESS [get_runs synth_1]] ne "100%"} { error "Synthesis failed." }
launch_runs impl_1 -to_step write_bitstream -jobs 12
wait_on_run impl_1
if {[get_property PROGRESS [get_runs impl_1]] ne "100%"} { error "Implementation/bitstream failed." }
open_run impl_1
set out_dir [file join $kit_dir output]
file mkdir $out_dir
report_timing_summary -report_unconstrained -file [file join $out_dir timing_summary.rpt]
report_utilization -file [file join $out_dir utilization.rpt]
report_drc -file [file join $out_dir drc.rpt]
check_timing -verbose -file [file join $out_dir check_timing.rpt]
foreach delay {max min} {
    set path [get_timing_paths -delay_type $delay -max_paths 1]
    if {![llength $path] || [get_property SLACK $path] < 0} {error "Timing failed: $delay"}
}
write_debug_probes -force [file join $out_dir debug_nets.ltx]
set bit [file join $kit_dir vivado_proj riscv_unified.runs impl_1 design_1_wrapper.bit]
file copy -force $bit [file join $out_dir riscv_unified.bit]
write_hw_platform -fixed -include_bit -force -file [file join $out_dir riscv_unified.xsa]
set ps_init [file join $kit_dir vivado_proj riscv_unified.gen sources_1 bd design_1 ip design_1_processing_system7_0_0 ps7_init.tcl]
file copy -force $ps_init [file join $out_dir ps7_init.tcl]
puts "UNIFIED_BUILD_SUCCESS=$out_dir"
close_project


