# 唯一统一模式 JTAG 烧录脚本 (A + B + C 全功能合一，不写 Flash)
set out [file dirname [file normalize [info script]]]
foreach name {riscv_unified.bit riscv_unified.xsa ps7_init.tcl riscv_unified.elf} {
    if {![file isfile [file join $out $name]]} {
        error "Missing unified board artifact: $name"
    }
}
connect
after 800
targets -set -nocase -filter {name =~ "Arm*#0"}
rst -system
after 1000
targets -set -nocase -filter {name =~ "xc7z010*"}
fpga -file [file join $out riscv_unified.bit]
targets -set -nocase -filter {name =~ "Arm*#0"}
stop
loadhw [file join $out riscv_unified.xsa]
source [file join $out ps7_init.tcl]
ps7_init
ps7_post_config
after 50
dow [file join $out riscv_unified.elf]
con
puts "PHOTO_SINGLE_CORE_RUNNING=OK"

