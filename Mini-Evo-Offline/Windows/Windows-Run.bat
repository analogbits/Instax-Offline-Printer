@echo off
setlocal
cd /d "%~dp0"

echo ========================================================
echo   Instax Mini Evo ^& Mini Evo 2 — Windows Desktop Suite
echo ========================================================

:: 1. Check for standard python command in PATH
set "PY_CMD="
python --version >nul 2>&1
if %errorlevel% equ 0 (
    set "PY_CMD=python"
    goto :FOUND_PYTHON
)

:: 2. Check for Windows Python Launcher (py.exe)
py -3 --version >nul 2>&1
if %errorlevel% equ 0 (
    set "PY_CMD=py -3"
    goto :FOUND_PYTHON
)

:: 3. Python is not installed — launch Zero-Install Standalone Edge App
echo [NOTICE] Python is not installed on this system.
echo Launching the Zero-Install Standalone Mini Evo Studio App...
echo (Uses Windows built-in Microsoft Edge WinRT Bluetooth — 100%% offline)
call "%~dp0Mini-Evo-Printer.bat"
exit /b 0

:FOUND_PYTHON
echo Python detected: %PY_CMD%
echo Checking required libraries (bleak, pillow)...
%PY_CMD% -c "import tkinter, bleak, PIL" >nul 2>&1
if %errorlevel% neq 0 (
    echo Installing required Bluetooth ^& Image libraries...
    %PY_CMD% -m pip install bleak pillow
    if %errorlevel% neq 0 (
        echo [WARNING] Could not install pip packages. Launching Standalone Edge App...
        call "%~dp0Mini-Evo-Printer.bat"
        exit /b 0
    )
)

echo Starting Mini Evo Offline Desktop GUI...
start "" %PY_CMD%w MiniEvoPrinterGUI.pyw 2>nul
if %errorlevel% neq 0 (
    %PY_CMD% MiniEvoPrinterGUI.pyw
)
