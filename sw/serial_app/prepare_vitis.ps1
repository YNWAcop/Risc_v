param([Parameter(Mandatory = $true)][string]$VitisRoot)

$ErrorActionPreference = 'Stop'
$install = (Resolve-Path -LiteralPath $VitisRoot).Path.Replace('\','/')
if (-not (Test-Path -LiteralPath (Join-Path $install 'bin\vitis.bat') -PathType Leaf)) {
    throw "Vitis not found under $install"
}
$workspace = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'vitis_ws')).Path.Replace('\','/')
$platform = "$workspace/riscv_platform/export/riscv_platform/riscv_platform.xpfm"
$handoff = "$workspace/riscv_platform/hw/riscv_pipeline_2020.xsa"
foreach ($required in @($platform, $handoff)) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) {
        throw "Missing packaged platform file: $required"
    }
}

foreach ($name in @('riscv_1207_app/riscv_1207_app.prj','riscv_ps_app_system/riscv_ps_app_system.sprj')) {
    $path = Join-Path $workspace $name
    [xml]$project = [IO.File]::ReadAllText($path)
    $project.DocumentElement.SetAttribute('platform', $platform)
    if ($project.DocumentElement.HasAttribute('location')) {
        $project.DocumentElement.SetAttribute('location', "$workspace/riscv_1207_app")
    }
    $project.Save($path)
}

$platformFile = "$workspace/riscv_platform/platform.spr"
$settings = Get-Content -Raw -LiteralPath $platformFile | ConvertFrom-Json
$settings.platHandOff = $handoff
$qemu = "$install/data/emulation/platforms/zynq/sw/a9_standalone/qemu"
foreach ($system in $settings.systems) {
    foreach ($domain in $system.domains) {
        if ($domain.PSObject.Properties['qemuArgs']) { $domain.qemuArgs = "$qemu/qemu_args.txt" }
        if ($domain.PSObject.Properties['qemuData']) { $domain.qemuData = "$qemu/" }
    }
}
[IO.File]::WriteAllText($platformFile, ($settings | ConvertTo-Json -Depth 20 -Compress))
Write-Output "VITIS_WORKSPACE=$workspace"
