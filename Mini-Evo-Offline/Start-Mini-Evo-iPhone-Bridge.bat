@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul && (
  py -3 cli\instax_evo.py --serve %*
) || (
  python cli\instax_evo.py --serve %*
)
pause
