@echo off
setlocal
cd /d "%~dp0"

set "TMP_DIR=%~dp0_dist_firefox"
set "TMP_ZIP=%~dp0telegram-web-auth-plugin-firefox.zip"
set "OUT_XPI=%~dp0telegram-web-auth-plugin-firefox.xpi"

if exist "%TMP_DIR%" rmdir /s /q "%TMP_DIR%"
if exist "%TMP_ZIP%" del /f /q "%TMP_ZIP%"
if exist "%OUT_XPI%" del /f /q "%OUT_XPI%"

mkdir "%TMP_DIR%"
copy /y "inject.js" "%TMP_DIR%\" >nul
copy /y "content.js" "%TMP_DIR%\" >nul
copy /y "background.js" "%TMP_DIR%\" >nul
copy /y "popup.html" "%TMP_DIR%\" >nul
copy /y "i18n.js" "%TMP_DIR%\" >nul
copy /y "popup.js" "%TMP_DIR%\" >nul

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$m = Get-Content -Raw -Encoding UTF8 'manifest.json' | ConvertFrom-Json;" ^
  "$m.background = @{ scripts = @('background.js') };" ^
  "$m | Add-Member -NotePropertyName 'browser_specific_settings' -NotePropertyValue @{ gecko = @{ id = 'telegram-web-auth-plugin@local.dev'; strict_min_version = '128.0' } } -Force;" ^
  "$json = $m | ConvertTo-Json -Depth 10;" ^
  "[System.IO.File]::WriteAllText('%TMP_DIR%\manifest.json', $json, [System.Text.UTF8Encoding]::new($false));" ^
  "Compress-Archive -Path '%TMP_DIR%\*' -DestinationPath '%TMP_ZIP%' -Force;" ^
  "Move-Item -Path '%TMP_ZIP%' -Destination '%OUT_XPI%' -Force"

if exist "%TMP_DIR%" rmdir /s /q "%TMP_DIR%"

if exist "%OUT_XPI%" (
  echo [OK] Packed Firefox XPI: %OUT_XPI%
) else (
  echo [ERROR] Failed to create Firefox XPI.
  exit /b 1
)
pause
