@echo off
setlocal
pushd "%~dp0board\unified" || goto bad
if not exist "bridge.py" goto bad
echo [RV32 Unified A+B+C] Starting local board service at http://127.0.0.1:8765 ...
if exist "%USERPROFILE%\AppData\Local\Programs\Python\Python310\python.exe" goto localpy
py -3 "%~dp0board\unified\bridge.py"
goto done
:localpy
"%USERPROFILE%\AppData\Local\Programs\Python\Python310\python.exe" "%~dp0board\unified\bridge.py"
:done
popd
pause
exit /b
:bad
echo [ERROR] Missing board\unified\bridge.py
pause
