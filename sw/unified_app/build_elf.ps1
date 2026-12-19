# 统一单模式 ARM 固件编译脚本 (Vitis 2025.2 BSP)
param(
    [string]$OutElf = "$PSScriptRoot\..\..\board\unified\riscv_unified.elf",
    [string]$VitisRoot = "F:\FPGA\Downloads\2025.2\Vitis",
    [string]$BspDir = "F:\RISC_V\visit_ws\riscv_platform\export\riscv_platform\sw\standalone_ps7_cortexa9_0",
    [string]$LinkerScript = "F:\RISC_V\visit_ws\riscv_ps_app\src\lscript.ld"
)
$ErrorActionPreference = 'Stop'
$gcc = Join-Path $VitisRoot 'gnu\aarch32\nt\gcc-arm-none-eabi\bin\arm-none-eabi-gcc.exe'
foreach ($req in @($gcc, (Join-Path $BspDir 'include\xparameters.h'), (Join-Path $BspDir 'lib\libxil.a'), $LinkerScript)) {
    if (-not (Test-Path $req)) { throw "Missing build dependency: $req" }
}
$objDir = Join-Path $env:TEMP 'rv32_unified_elf_obj'
New-Item -ItemType Directory -Path $objDir -Force | Out-Null
New-Item -ItemType Directory -Path (Split-Path $OutElf -Parent) -Force | Out-Null

$flags = @('-mcpu=cortex-a9','-mfpu=vfpv3','-mfloat-abi=hard','-DSDT','-Wall','-Wextra','-O2')
& $gcc @flags "-I$BspDir\include" -c "$PSScriptRoot\main.c" -o "$objDir\main.o"
if ($LASTEXITCODE -ne 0) { throw "Compile main.c failed" }
& $gcc -mcpu=cortex-a9 -mfpu=vfpv3 -mfloat-abi=hard -o $OutElf "$objDir\main.o" "-specs=$BspDir\Xilinx.spec" '-Wl,-build-id=none' "-Wl,-T,$LinkerScript" "-L$BspDir\lib" '-Wl,--start-group,-lxilstandalone,-lxil,-lxiltimer,-lgcc,-lc,--end-group'
if ($LASTEXITCODE -ne 0) { throw "Link unified ELF failed" }
Write-Host "[OK] Built unified ARM ELF: $OutElf"
