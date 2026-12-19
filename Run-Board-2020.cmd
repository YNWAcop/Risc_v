@echo off
setlocal
cd /d "%~dp0"
set "XSCT=D:\vivado\2025.2\Vitis\bin\xsct.bat"
if exist "D:\Xilinx\Vitis\2020.2\bin\xsct.bat" set "XSCT=D:\Xilinx\Vitis\2020.2\bin\xsct.bat"
if exist "C:\Xilinx\Vitis\2020.2\bin\xsct.bat" set "XSCT=C:\Xilinx\Vitis\2020.2\bin\xsct.bat"
if not exist "%XSCT%" set "XSCT=F:\FPGA\Downloads\2025.2\Vitis\bin\xsct.bat"
if not exist "%XSCT%" for %%I in (xsct.bat) do if not "%%~$PATH:I"=="" set "XSCT=%%~$PATH:I"
if defined RV32_XSCT set "XSCT=%RV32_XSCT%"
if not exist "%XSCT%" (
  echo XSCT not found. Open XSCT and source output/start_1207.tcl manually.
  pause
  exit /b 1
)
echo Using %XSCT%
echo This resets the connected Zybo Z7-10 and loads the lab via JTAG.
echo Connect the browser serial port first. Press Ctrl+C to cancel.
pause
call "%XSCT%" RISC-V_1207_2020_2_Complete/output/start_1207.tcl
if errorlevel 1 (
  echo Download failed. Check JTAG and the messages above.
  pause
  exit /b 1
)
echo Check the browser serial log for PL ready and Select a number.
pause
