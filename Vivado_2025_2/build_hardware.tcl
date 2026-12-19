set kit_dir [file normalize [file dirname [info script]]]
set project_file [file join $kit_dir hw_2025_2 riscv_pipeline_2025.xpr]
if {![file exists $project_file]} {
    source [file join $kit_dir create_hardware.tcl]
} else {
    open_project $project_file
}
launch_runs synth_1 -jobs 4
wait_on_run synth_1
if {[get_property PROGRESS [get_runs synth_1]] ne "100%"} {error "Synthesis failed. See runme.log."}
launch_runs impl_1 -to_step write_bitstream -jobs 4
wait_on_run impl_1
if {[get_property PROGRESS [get_runs impl_1]] ne "100%"} {error "Implementation/bitstream failed. See runme.log."}
open_run impl_1
file mkdir [file join $kit_dir output]
report_timing_summary -file [file join $kit_dir output timing_summary.rpt]
write_debug_probes -force [file join $kit_dir output debug_nets.ltx]
set bit [file join $kit_dir hw_2025_2 riscv_pipeline_2025.runs impl_1 design_1_wrapper.bit]
file copy -force $bit [file join $kit_dir output design_1_wrapper.bit]
write_hw_platform -fixed -include_bit -force -file [file join $kit_dir output riscv_pipeline_2025.xsa]
set ps_init [file join $kit_dir hw_2025_2 riscv_pipeline_2025.gen sources_1 bd design_1 ip design_1_processing_system7_0_0 ps7_init.tcl]
file copy -force $ps_init [file join $kit_dir output ps7_init.tcl]
puts "PIPELINE_BUILD_SUCCESS=[file join $kit_dir output]"
close_project

