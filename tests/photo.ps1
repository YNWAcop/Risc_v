param([string]$Bin="D:/vivado/2025.2/Vivado/bin")
$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
New-Item -ItemType Directory -Force .photo-test | Out-Null
node -e "const fs=require('fs'),w=require('./web/image_studio/assembler').assemble(fs.readFileSync('web/photo/kernel.s','utf8')).words;fs.writeFileSync('.photo-test/prog.hex',w.map(v=>v.toString(16)).join('\n'))"
if($LASTEXITCODE){throw 'assembler'}
node tests/lab.cjs
if($LASTEXITCODE){throw "lab fixture"}
Copy-Item tests/cat64.hex .photo-test/cat.hex
Set-Location .photo-test
& "$Bin/xvlog.bat" -sv ../hw/core/rv32_pipeline.v ../hw/photo/photo.v ../tests/photo.sv
if($LASTEXITCODE){throw 'xvlog'}
& "$Bin/xelab.bat" tb_photo -s run_photo
if($LASTEXITCODE){throw 'xelab'}
& "$Bin/xsim.bat" run_photo -runall
if($LASTEXITCODE -or (Select-String -Path xsim.log -Pattern 'PASS N=').Count -ne 16){throw 'simulation failed'}
if((Select-String -Path xsim.log -Pattern 'LAB PASS').Count -ne 16){throw "lab failed"}
