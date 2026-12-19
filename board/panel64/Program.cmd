@echo off
setlocal
cd /d "%~dp0"
set "XSCT=F:\FPGA\Downloads\2025.2\Vitis\bin\xsct.bat"
if not exist "%XSCT%" set "XSCT=D:\vivado\2025.2\Vitis\bin\xsct.bat"
if not exist "%XSCT%" for %%I in (xsct.bat) do if not "%%~$PATH:I"=="" set "XSCT=%%~$PATH:I"
if defined RV32_XSCT set "XSCT=%RV32_XSCT%"
if not exist "%XSCT%" (
  echo [ERROR] xsct.bat not found. Set RV32_XSCT first.
  pause
  exit /b 1
)
echo Temporary JTAG download to a single Zybo Z7-10. Current program will stop.
echo Close other JTAG targets first. Ctrl+C cancels.
pause
call "%XSCT%" run.tcl
pause
