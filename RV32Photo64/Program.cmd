@echo off
cd /d "%~dp0board"
echo Temporary JTAG download to a single Zybo Z7-10. Current program will stop.
echo Close other JTAG targets first. Ctrl+C cancels.
pause
call "F:\FPGA\Downloads\2025.2\Vitis\bin\xsct.bat" run.tcl
pause
