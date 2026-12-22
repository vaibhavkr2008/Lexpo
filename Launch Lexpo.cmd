@echo off
cd /d "%~dp0"
python lexpo.py
if errorlevel 1 pause
