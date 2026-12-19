# Build a matched v2 board kit outside the checkout. Use a new short ASCII path.
param([Parameter(Mandatory=$true)][string]$BuildDir,
      [string]$Tools='D:/vivado/2025.2')
$ErrorActionPreference='Stop'
$root=(Resolve-Path "$PSScriptRoot/../..").Path
$pl="$root/Vivado_2025_2"
if ($BuildDir -notmatch '^[A-Za-z]:[\\/][a-zA-Z0-9_./\\-]+$' -or (Test-Path $BuildDir)) {
    throw 'Choose a fresh absolute ASCII directory without spaces.'
}
New-Item -ItemType Directory -Path $BuildDir | Out-Null
Copy-Item "$pl/src" $BuildDir -Recurse
Copy-Item "$pl/*.tcl","$pl/*.xdc" $BuildDir
Copy-Item $PSScriptRoot "$BuildDir/PS_Vitis" -Recurse
Push-Location $BuildDir
try {
    & "$Tools/Vivado/bin/vivado.bat" -mode batch -source build_hardware.tcl
    if ($LASTEXITCODE -ne 0) { throw 'Vivado build failed' }
    & ./PS_Vitis/build_application.ps1 -VitisRoot $Tools
    Copy-Item ./PS_Vitis/vitis_ws/riscv_1207_app/Debug/riscv_1207_app.elf ./output/riscv_ps_app.elf
    Copy-Item "$pl/output/start_1207.tcl" ./output
    Copy-Item "$root/RV32-Image.html" .
    Write-Host "XSCT: source {$BuildDir/output/start_1207.tcl}"
} finally {
    Pop-Location
}
