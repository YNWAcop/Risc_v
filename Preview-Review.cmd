@echo off
setlocal
cd /d "%~dp0"
where python >nul 2>&1
if not errorlevel 1 (
  python board\photo\preview_review.py
) else (
  py -3 board\photo\preview_review.py
)
pause
