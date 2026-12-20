param([string]$Bin="D:/vivado/2025.2/Vivado/bin")
$ErrorActionPreference='Stop'
if(!(Test-Path "$Bin/xvlog.bat") -and !$PSBoundParameters.ContainsKey("Bin")){
    $Bin="D:/AMD/2025.2/Vivado/bin"
}
Push-Location "$PSScriptRoot/.."
try {
New-Item -ItemType Directory -Force .photo-test | Out-Null
node -e "const fs=require('fs'),w=require('./web/image_studio/assembler').assemble(fs.readFileSync('web/photo/kernel.s','utf8')).words;fs.writeFileSync('.photo-test/prog.hex',w.map(v=>v.toString(16)).join('\n'))"
if($LASTEXITCODE){throw 'assembler'}
node tests/lab.cjs
if($LASTEXITCODE){throw "lab fixture"}
node tests/xlap.cjs --fixtures
if($LASTEXITCODE){throw "XLAP fixture"}
node tests/xlap-photo.cjs --fixtures
if($LASTEXITCODE){throw "XLAP photo fixture"}
Copy-Item tests/cat64.hex .photo-test/cat.hex
Set-Location .photo-test
& "$Bin/xvlog.bat" -sv ../hw/peripherals/conv/rtl/conv_ip.v ../hw/peripherals/conv/sim/tb_conv.sv ../hw/core/rv32_pipeline.v ../hw/photo/photo.v ../tests/photo.sv
if($LASTEXITCODE){throw 'xvlog'}
& "$Bin/xelab.bat" tb_conv -s unit_conv
if($LASTEXITCODE){throw 'xelab conv'}
& "$Bin/xsim.bat" unit_conv -runall -log conv.log
if($LASTEXITCODE -or !(Select-String -Path conv.log -SimpleMatch 'CONV PASS 32/32')){throw 'conv unit failed'}
& "$Bin/xelab.bat" tb_photo -debug typical -s run_photo
if($LASTEXITCODE){throw 'xelab'}
& "$Bin/xsim.bat" run_photo -tclbatch ../tests/xlap_wave.tcl
if($LASTEXITCODE -or (Select-String -Path xsim.log -Pattern '^PASS N=').Count -ne 16){throw 'simulation failed'}
if((Select-String -Path xsim.log -Pattern '^BINARY PASS N=').Count -ne 24){throw "XLAP photos failed"}
if((Select-String -Path xsim.log -Pattern 'LAB PASS').Count -ne 16){throw "lab failed"}
if(!(Select-String -Path xsim.log -SimpleMatch 'XLAP RTL PASS')){throw "XLAP failed"}
if(!(Test-Path xlap.vcd)){throw 'missing XLAP waveform'}
} finally {
    Pop-Location
}
