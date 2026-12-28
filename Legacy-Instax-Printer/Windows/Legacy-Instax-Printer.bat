@echo off
setlocal
title Legacy Instax Printer — Wi-Fi Direct Studio (SP-1 / SP-2 / SP-3)
cd /d "%~dp0"

set "PY_CMD="
python --version >nul 2>&1
if %errorlevel% equ 0 (
    set "PY_CMD=python"
    goto :FOUND_PY
)
py -3 --version >nul 2>&1
if %errorlevel% equ 0 (
    set "PY_CMD=py -3"
    goto :FOUND_PY
)

:: Python not installed — open standalone Web Studio in Edge/Chrome instead of hanging hidden
set "WEB_HTML=%~dp0..\Web-WiFi-Offline\LegacyInstaxPrinterWeb.html"
if exist "%WEB_HTML%" (
    for %%I in ("%WEB_HTML%") do set "WEB_FULL=%%~fI"
    set "WEB_URL=file:///%WEB_FULL:\=/%"
    if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
        start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app="%WEB_URL%"
        exit /b 0
    )
    if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
        start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" --app="%WEB_URL%"
        exit /b 0
    )
    start "" "%WEB_URL%"
    exit /b 0
)
exit /b 1

:FOUND_PY
%PY_CMD% -c "import tkinter, PIL" >nul 2>&1
if %errorlevel% neq 0 (
    %PY_CMD% -m pip install pillow >nul 2>&1
)

if exist "%~dp0LegacyInstaxPrinterGUI.pyw" (
    start "" %PY_CMD%w LegacyInstaxPrinterGUI.pyw 2>nul
    if %errorlevel% equ 0 exit /b 0
)
%PY_CMD% LegacyInstaxPrinterGUI.py
