set ws_dir [file normalize [lindex $argv 0]]
set hardware [file normalize [lindex $argv 1]]
if {![file isfile $hardware]} {puts stderr "Missing XSA: $hardware"; exit 1}
if {[catch {
    file mkdir $ws_dir
    setws $ws_dir
    platform create -name riscv_platform -hw $hardware -proc ps7_cortexa9_0 -os standalone
    platform active riscv_platform
    domain active standalone_domain
    bsp config stdin ps7_uart_1
    bsp config stdout ps7_uart_1
    platform generate
    puts "1207_PLATFORM_READY=$ws_dir"
} message]} {
    puts stderr $message
    exit 1
}
