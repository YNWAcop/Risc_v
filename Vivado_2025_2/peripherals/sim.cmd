@echo off
set "P=%~dp0"
call xvlog -sv "%P%..\src\rv32_pipeline.v" "%P%panel.v" "%P%tb.sv" || exit /b 1
call xelab tb -s panel_sim || exit /b 1
call xsim panel_sim -runall || exit /b 1
findstr /C:"ALL PANEL TESTS PASS" xsim.log || exit /b 1
call xvlog -sv "%P%patterns.sv" || exit /b 1
call xelab patterns -s patterns_sim || exit /b 1
call xsim patterns_sim -runall || exit /b 1
findstr /C:"32 PANEL PATTERN TESTS PASS" xsim.log || exit /b 1
