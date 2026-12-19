@echo off
setlocal
set "GCC=F:\FPGA\Downloads\2025.2\Vitis\gnu\aarch32\nt\gcc-arm-none-eabi\bin\arm-none-eabi-gcc.exe"
if not exist "%GCC%" set "GCC=D:\vivado\2025.2\Vitis\gnu\aarch32\nt\gcc-arm-none-eabi\bin\arm-none-eabi-gcc.exe"
if not exist "%GCC%" for %%I in (arm-none-eabi-gcc.exe) do if not "%%~$PATH:I"=="" set "GCC=%%~$PATH:I"
if not exist "%GCC%" (
  echo [ERROR] arm-none-eabi-gcc.exe not found.
  exit /b 1
)
set "OUT=%~1"
if "%OUT%"=="" set "OUT=%~dp0..\..\board\panel64\live.elf"
"%GCC%" -mcpu=cortex-a9 -marm -mfloat-abi=soft -ffreestanding -fno-builtin -nostdlib -Os "%~dp0start.S" "%~dp0uart.c" -Wl,-T,"%~dp0io.ld" -o "%OUT%"
if errorlevel 1 exit /b 1
echo [OK] Compiled ARM OCM firmware: %OUT%
