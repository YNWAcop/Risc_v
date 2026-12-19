# Run only with a single idle Zybo connected.
set out [file dirname [file normalize [info script]]]
foreach name {design_1_wrapper.bit riscv_pipeline_2025.xsa ps7_init.tcl io_test.elf} {
 if {![file isfile $out/$name]} {error "Missing $name"}
}
connect
targets -set -nocase -filter {name =~ "Arm*#0"}
rst -system
after 1000
targets -set -nocase -filter {name =~ "xc7z010*"}
fpga -file $out/design_1_wrapper.bit
targets -set -nocase -filter {name =~ "Arm*#0"}
stop
loadhw $out/riscv_pipeline_2025.xsa
source $out/ps7_init.tcl
ps7_init
ps7_post_config
dow $out/io_test.elf
con
