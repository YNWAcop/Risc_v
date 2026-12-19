param([Parameter(Mandatory = $true)][string]$VitisRoot)

$ErrorActionPreference = 'Stop'
$toolchain = Join-Path $VitisRoot 'gnu\aarch32\nt\gcc-arm-none-eabi\bin'
$compiler = Join-Path $toolchain 'arm-none-eabi-gcc.exe'
$app = Join-Path $PSScriptRoot 'vitis_ws\riscv_1207_app'
$source = Join-Path $app 'src'
$domain = Join-Path $PSScriptRoot 'vitis_ws\riscv_platform\export\riscv_platform\sw\riscv_platform\standalone_domain'
$headers = Join-Path $domain 'bspinclude\include'
$libraries = Join-Path $domain 'bsplib\lib'
foreach ($required in @($compiler, (Join-Path $headers 'xparameters.h'), (Join-Path $libraries 'libxil.a'))) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) {
        throw "Missing ARM build dependency: $required"
    }
}

$debug = Join-Path $app 'Debug'
New-Item -ItemType Directory -Path $debug -Force | Out-Null
$object = Join-Path $debug 'helloworld.o'
$elf = Join-Path $debug 'riscv_1207_app.elf'
$flags = @('-mcpu=cortex-a9','-mfpu=vfpv3','-mfloat-abi=hard')
& $compiler @flags '-Wall' '-Wextra' '-O0' '-g3' "-I$headers" -c (Join-Path $source 'helloworld.c') -o $object
if ($LASTEXITCODE -ne 0) { throw 'ARM compilation failed.' }

$spec = Join-Path $source 'Xilinx.spec'
$linkerScript = Join-Path $source 'lscript.ld'
& $compiler @flags -o $elf $object "-specs=$spec" '-Wl,-build-id=none' "-Wl,-T,$linkerScript" "-L$libraries" '-Wl,--start-group,-lxil,-lgcc,-lc,--end-group'
if ($LASTEXITCODE -ne 0) { throw 'ARM linking failed.' }
Write-Output "ARM_BUILD_SUCCESS=$elf"
