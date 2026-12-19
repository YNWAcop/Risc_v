# Run only with a single idle Zybo connected.
set out [file dirname [file normalize [info script]]]
foreach name {live.bit live.xsa ps7_init.tcl live.elf} {
 if {![file isfile $out/$name]} {error "Missing $name"}
}
connect
after 1000
targets -set -nocase -filter {name =~ "Arm*#0"}
rst -system
after 1000
targets -set -nocase -filter {name =~ "xc7z010*"}
fpga -file $out/live.bit
targets -set -nocase -filter {name =~ "Arm*#0"}
stop
loadhw $out/live.xsa
source $out/ps7_init.tcl
ps7_init
ps7_post_config
dow $out/live.elf
con

