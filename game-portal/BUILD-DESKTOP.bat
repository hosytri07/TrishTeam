@echo off
chcp 65001 >nul 2>&1
title TrishTEAM Game - Build app may tinh
REM Build app may tinh "TrishTEAM Game" (Tauri). Can Rust + Node.js nhu khi build cac app S-RETC.
cd /d "%~dp0desktop"
where cargo >nul 2>&1
if errorlevel 1 (
  echo  [LOI] May chua co Rust ^(cargo^). Cai tai https://rustup.rs roi chay lai.
  pause
  exit /b 1
)
if not exist node_modules (
  echo  [1/2] Cai cong cu Tauri lan dau...
  call npm install
  if errorlevel 1 ( pause & exit /b 1 )
)
echo  [2/2] Dang build app, lan dau mat vai phut...
call npm run build
if errorlevel 1 (
  echo.
  echo  [LOI] Build that bai. Chup man hinh loi gui Claude.
  pause
  exit /b 1
)
echo.
echo  XONG. Bo cai nam o: desktop\src-tauri\target\release\bundle\nsis
explorer "%~dp0desktop\src-tauri\target\release\bundle\nsis"
pause
