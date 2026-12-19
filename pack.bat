@echo off
setlocal
cd /d "%~dp0"

set "OUT_ZIP=%~dp0telegram-web-auth-plugin.zip"
if exist "%OUT_ZIP%" del /f /q "%OUT_ZIP%"

powershell -NoProfile -ExecutionPolicy Bypass -Command "Compress-Archive -Path 'manifest.json','inject.js','content.js','background.js','popup.html','popup.js','i18n.js' -DestinationPath '%OUT_ZIP%' -Force"

if exist "%OUT_ZIP%" (
  echo [OK] Packed: %OUT_ZIP%
) else (
  echo [ERROR] Failed to create zip.
  exit /b 1
)
pause
