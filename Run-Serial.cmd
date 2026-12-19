@echo off
setlocal
cd /d "%~dp0"
set "XSCT=F:\FPGA\Downloads\2025.2\Vitis\bin\xsct.bat"
if not exist "%XSCT%" set "XSCT=D:\vivado\2025.2\Vitis\bin\xsct.bat"
if not exist "%XSCT%" for %%I in (xsct.bat) do if not "%%~$PATH:I"=="" set "XSCT=%%~$PATH:I"
if defined RV32_XSCT set "XSCT=%RV32_XSCT%"
if not exist "%XSCT%" (
  echo [ERROR] Vitis xsct.bat not found. Please set RV32_XSCT.
  pause
  exit /b 1
)
echo [Serial Target] Using %XSCT%
echo Resetting Zybo Z7-10 and loading board\serial via JTAG.
echo Connect browser serial (115200 8N1) first. Press Ctrl+C to cancel.
pause
call "%XSCT%" "%~dp0board\serial\start_1207.tcl"
if errorlevel 1 (
  echo [ERROR] Download failed. Check JTAG and serial port.
  pause
  exit /b 1
)
echo [OK] Loaded. Check browser serial log for PL ready and menu.
pause
