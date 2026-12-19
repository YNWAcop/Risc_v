@echo off
setlocal
set "P=%~dp0"
set "S=%P%..\..\RISC-V_1207_2020_2_Complete\PS_Vitis\vitis_ws\riscv_1207_app\src"
arm-none-eabi-gcc -mcpu=cortex-a9 -marm -mfloat-abi=soft -ffreestanding -fno-builtin -nostdlib -Os -I"%S%" "%P%start.S" "%P%io_test.c" "%S%\board_io.c" -Wl,-T,"%P%io.ld" -o io_test.elf
exit /b %errorlevel%
