# 一键全链路验证脚本：前端构建 -> JS/Python 回归 -> ARM 固件编译 -> Vivado XSim 仿真
param([switch]$SkipXSim)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path "$PSScriptRoot\..").Path

Write-Host "=== [1/5] 重建三套便携前端网页 (RV32-Image / RV32-Photo64 / RV32-Lab) ==="
python "$repo\web\image_studio\build.py"
python "$repo\web\panel64_live\build.py"
python "$repo\web\pipeline_lab\build.py"

Write-Host "=== [2/5] 运行 B 组核心回归测试 (动态预测 / 4~16 分辨率 / 汇编器 / Trace) ==="
node "$repo\tests\program.cjs"
if ($LASTEXITCODE -ne 0) { throw "tests/program.cjs failed" }

Write-Host "=== [3/5] 检查 A/B/C 三组 JS 与 Python 语法 ==="
foreach ($js in @(
    "$repo\web\shared\sim.js",
    "$repo\web\shared\pixels.js",
    "$repo\web\shared\pet.js",
    "$repo\web\image_studio\picture.js",
    "$repo\web\panel64_live\live.js",
    "$repo\web\panel64_live\photo.js",
    "$repo\tests\pet\tests.js"
)) {
    node --check $js
    if ($LASTEXITCODE -ne 0) { throw "Syntax error in $js" }
}
python -m py_compile "$repo\web\panel64_live\bridge.py" "$repo\board\panel64\bridge.py" "$repo\web\image_studio\build.py" "$repo\web\panel64_live\build.py" "$repo\web\pipeline_lab\build.py"
if ($LASTEXITCODE -ne 0) { throw "Python compile check failed" }

Write-Host "=== [4/5] 验证 ARM Cortex-A9 裸机固件编译 (panel64_fw) ==="
$tmpElf = Join-Path $env:TEMP "rv32_panel64_check.elf"
cmd /c "`"$repo\sw\panel64_fw\build_fw.cmd`" `"$tmpElf`""
if ($LASTEXITCODE -ne 0) { throw "ARM firmware compilation failed" }
Remove-Item $tmpElf -Force -ErrorAction SilentlyContinue

if (-not $SkipXSim) {
    Write-Host "=== [5/5] 运行 Vivado 2025.2 XSim RTL 仿真 (统一核 + serial_top + panel64 tb/tb64) ==="
    cmd /c "`"$repo\hw\sim\run_sim.cmd`""
    if ($LASTEXITCODE -ne 0) { throw "XSim RTL verification failed" }
} else {
    Write-Host "=== [5/5] 已按参数跳过 XSim 仿真 ==="
}

Write-Host "`n[PASS] 全链路验证全部通过！" -ForegroundColor Green
