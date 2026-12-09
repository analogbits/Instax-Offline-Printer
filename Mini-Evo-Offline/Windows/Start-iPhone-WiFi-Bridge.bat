@echo off
setlocal
cd /d "%~dp0"

echo ========================================================
echo   Mini Evo ^& Mini Evo 2 — iPhone / Safari Wi-Fi Bridge
echo ========================================================
echo Hosting Mini Evo Offline Studio on your local Wi-Fi (port 8766)...
echo Open the displayed http://192.168.x.x:8766 URL on your iPhone/iPad!
echo.

python --version >nul 2>&1
if %errorlevel% equ 0 (
    python "%~dp0instax_evo.py" --serve --port 8766
    pause
    exit /b 0
)

py -3 --version >nul 2>&1
if %errorlevel% equ 0 (
    py -3 "%~dp0instax_evo.py" --serve --port 8766
    pause
    exit /b 0
)

echo [ERROR] Python 3 is required to host the local iPhone Wi-Fi Bluetooth Bridge.
echo Install Python 3 from https://www.python.org/downloads/ or via: winget install Python.Python.3.11
pause
exit /b 1
