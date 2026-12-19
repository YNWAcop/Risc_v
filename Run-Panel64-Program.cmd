@echo off
setlocal
cd /d "%~dp0board\panel64"
set "XSCT=F:\FPGA\Downloads\2025.2\Vitis\bin\xsct.bat"
if not exist "%XSCT%" set "XSCT=D:\vivado\2025.2\Vitis\bin\xsct.bat"
if not exist "%XSCT%" for %%I in (xsct.bat) do if not "%%~$PATH:I"=="" set "XSCT=%%~$PATH:I"
if defined RV32_XSCT set "XSCT=%RV32_XSCT%"
if not exist "%XSCT%" (
  echo [ERROR] Vitis xsct.bat not found. Please set RV32_XSCT.
  pause
  exit /b 1
)
echo [Panel64 Target] Using %XSCT%
echo Temporary JTAG download to a single Zybo Z7-10 (no Flash write).
echo Close other JTAG targets first. Press Ctrl+C to cancel.
pause
call "%XSCT%" run.tcl
if errorlevel 1 (
  echo [ERROR] Download failed. Check JTAG and power.
  pause
  exit /b 1
)
echo [OK] Loaded. Run Run-Panel64-Live.cmd to start web live bridge.
pause
