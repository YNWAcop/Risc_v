# Run in XSCT after opening the PC serial terminal at 115200 8N1.
set out [file dirname [file normalize [info script]]]
foreach file {design_1_wrapper.bit riscv_pipeline_2025.xsa ps7_init.tcl riscv_ps_app.elf} {
    if {![file isfile [file join $out $file]]} {
        error "Missing board artifact: $file"
    }
}

connect
targets -set -nocase -filter {name =~ "xc7z010*"}
targets -set -nocase -filter {name =~ "Arm*#0"}
rst -system
after 1000

targets -set -nocase -filter {name =~ "xc7z010*"}
fpga -file [file join $out design_1_wrapper.bit]
targets -set -nocase -filter {name =~ "Arm*#0"}
stop
loadhw [file join $out riscv_pipeline_2025.xsa]
source [file join $out ps7_init.tcl]
ps7_init
ps7_post_config
after 50

targets -set -filter {name == "APU"}
puts "AXI UART Lite status: [mrd 0x42c00008]"

targets -set -nocase -filter {name =~ "Arm*#0"}
dow [file join $out riscv_ps_app.elf]
con

