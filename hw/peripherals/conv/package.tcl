# Source before creating the photo project. Never compile the testbench as IP.
proc package_conv_ip {hw_dir} {
    set conv [file join $hw_dir peripherals conv]
    set repo [file join $conv repo]
    set dest [file join $repo conv_ip_1_0]
    set work [file join $conv package_project]
    if {[file exists $dest] || [file exists $work]} {
        error "Use a clean hw tree. Existing generated conv IP or package project in $conv"
    }
    create_project conv_ip $work -part xc7z010clg400-1
    add_files -norecurse [file join $conv rtl conv_ip.v]
    set_property top conv_ip [current_fileset]
    update_compile_order -fileset sources_1
    ipx::package_project -root_dir $dest -vendor team.local -library user \
        -taxonomy /UserIP -import_files -set_current true
    set core [ipx::current_core]
    set_property name conv_ip $core
    set_property version 1.0 $core
    set_property display_name {XLAP binary Laplacian} $core
    set_property description {Combinational four-neighbour binary inner edge} $core
    ipx::create_xgui_files $core
    ipx::update_checksums $core
    ipx::check_integrity $core
    ipx::save_core $core
    close_project
    return $repo
}
