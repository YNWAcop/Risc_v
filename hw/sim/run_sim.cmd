@echo off
setlocal
set "VIVBIN=F:\FPGA\Downloads\2025.2\Vivado\bin"
if not exist "%VIVBIN%\xvlog.bat" set "VIVBIN=D:\vivado\2025.2\Vivado\bin"
if not exist "%VIVBIN%\xvlog.bat" (
  echo [ERROR] Vivado 2025.2 bin directory not found.
  exit /b 1
)
set "SIMDIR=%TEMP%\rv32_xsim_check"
if exist "%SIMDIR%" rmdir /s /q "%SIMDIR%"
mkdir "%SIMDIR%"
copy /y "%~dp0..\core\rv32_pipeline.v" "%SIMDIR%\" >nul
copy /y "%~dp0..\serial_top\riscvsingle_dynamic_load.v" "%SIMDIR%\" >nul
copy /y "%~dp0..\panel64_top\panel.v" "%SIMDIR%\" >nul
copy /y "%~dp0tb64.sv" "%SIMDIR%\" >nul
copy /y "%~dp0tb_predict.sv" "%SIMDIR%\" >nul
pushd "%SIMDIR%"
echo [1/4] Compiling core, serial_top, panel64_top RTL (xvlog)...
call "%VIVBIN%\xvlog.bat" rv32_pipeline.v riscvsingle_dynamic_load.v panel.v
if errorlevel 1 goto fail
call "%VIVBIN%\xvlog.bat" --sv tb64.sv tb_predict.sv
if errorlevel 1 goto fail
echo [2/4] Elaborating serial_top (fpga_top_dynamic)...
call "%VIVBIN%\xelab.bat" fpga_top_dynamic -s sim_serial
if not exist "xsim.dir\sim_serial" goto fail
echo [3/4] Running BHT/BTB dynamic branch predictor RTL simulation (tb_predict)...
call "%VIVBIN%\xelab.bat" tb_predict -s sim_predict
if not exist "xsim.dir\sim_predict" goto fail
call "%VIVBIN%\xsim.bat" sim_predict -R > predict.log 2>&1
type predict.log
findstr /C:"PREDICT ALL PASS" predict.log >nul || goto fail
echo [4/4] Running 64x64 4-resolution full simulation (tb64)...
call "%VIVBIN%\xelab.bat" tb64 -s sim_tb64
if not exist "xsim.dir\sim_tb64" goto fail
call "%VIVBIN%\xsim.bat" sim_tb64 -R > tb64.log 2>&1
type tb64.log
findstr /C:"ALL PASS" tb64.log >nul || goto fail
popd
echo [ALL XSIM CHECKS PASSED]
exit /b 0
:fail
popd
echo [XSIM CHECK FAILED]
exit /b 1
