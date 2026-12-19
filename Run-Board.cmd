@echo off
setlocal
cd /d "%~dp0board\photo"
set "XSCT=F:\FPGA\Downloads\2025.2\Vitis\bin\xsct.bat"
if not exist "%XSCT%" set "XSCT=D:\vivado\2025.2\Vitis\bin\xsct.bat"
if not exist "%XSCT%" for %%I in (xsct.bat) do if not "%%~$PATH:I"=="" set "XSCT=%%~$PATH:I"
if defined RV32_XSCT set "XSCT=%RV32_XSCT%"
if not exist "%XSCT%" (
  echo [ERROR] Vitis xsct.bat not found. Please set RV32_XSCT.
  pause
  exit /b 1
)
echo [Single RV32 Photo] Using %XSCT%
echo Single JTAG download to Zybo Z7-10 (no Flash write).
echo Close other JTAG/serial tools first. Press Ctrl+C to cancel.
pause
call "%XSCT%" run.tcl
if errorlevel 1 (
  echo [ERROR] Download failed. Check JTAG and board power.
  pause
  exit /b 1
)
echo [OK] Single RV32 Photo board ready! Run Run-Web.cmd to launch web studio.
pause

