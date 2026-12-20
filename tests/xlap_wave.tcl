# Only capture the two four-word compatibility probes (1110 and 1111).
open_vcd xlap.vcd
foreach signal {
    /tb_photo/clk /tb_photo/dut/go /tb_photo/dut/core/dbg_xlap_ex
    /tb_photo/center /tb_photo/neighbors /tb_photo/edge_out
    /tb_photo/dut/core/dbg_alu /tb_photo/dut/x12
    /tb_photo/dut/we /tb_photo/dut/addr /tb_photo/dut/wd
    /tb_photo/dut/done /tb_photo/mon
} {
    set obj [get_objects $signal]
    if {![llength $obj]} {error "Missing probe $signal"}
    log_vcd $obj
}
run 1800 ns
close_vcd
run all
