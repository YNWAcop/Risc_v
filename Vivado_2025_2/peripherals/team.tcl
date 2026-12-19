# Run in a new empty directory, never overwrite an existing project.
set vroot [file dirname [file dirname [file normalize [info script]]]]
set scratch [file normalize ./C_team]
if {[file exists $scratch]} {error "Choose a fresh build directory"}
file mkdir $scratch
foreach item {src create_hardware.tcl preset.tcl build_hardware.tcl riscv_ila.xdc peripherals} {
 file copy [file join $vroot $item] $scratch
}
source $scratch/build_hardware.tcl
