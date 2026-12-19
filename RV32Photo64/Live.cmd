@echo off
setlocal
pushd "%~dp0" || goto bad
if not exist "bridge.py" goto bad
echo [RV3] Starting local board service...
if exist "%USERPROFILE%\AppData\Local\Programs\Python\Python310\python.exe" goto local
py -3 "%~dp0bridge.py"
goto done
:local
"%USERPROFILE%\AppData\Local\Programs\Python\Python310\python.exe" "%~dp0bridge.py"
:done
popd
pause
exit /b
:bad
echo Missing project folder or bridge.py in "%~dp0"
pause
