@echo off
chcp 65001 >nul 2>&1
title TrishTEAM Game - Dua kho game len web
REM Kho game game.trishteam.io.vn (du an Vercel rieng, KHONG dung toi website S-RETC).
REM Trang goc = trang chon game (index.html + games.json). Moi game nam trong 1 thu muc con.
REM Chep sang %USERPROFILE%\trishteam-game (ngoai git) roi deploy tu do.

set "ROOT=%~dp0"
set "SRC=%~dp0web\"
set "DST=%USERPROFILE%\trishteam-game"
set "OLD=%USERPROFILE%\huyet-khuc-vo-lam"
set "ORG="
if exist "%ROOT%..\.vercel\project.json" (
  for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "(Get-Content -Raw '%ROOT%..\.vercel\project.json' | ConvertFrom-Json).orgId"`) do set "ORG=%%i"
)
set "SCOPE="
if not "%ORG%"=="" set "SCOPE=--scope %ORG%"

if not exist "%DST%" mkdir "%DST%"
REM giu lien ket voi du an Vercel cu (da gan ten mien game.trishteam.io.vn)
if not exist "%DST%\.vercel\project.json" if exist "%OLD%\.vercel\project.json" (
  mkdir "%DST%\.vercel" 2>nul
  copy /Y "%OLD%\.vercel\project.json" "%DST%\.vercel\project.json" >nul
)
robocopy "%SRC%." "%DST%" /E /XF *.bat *.md *.bak .vercelignore /XD .vercel /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 (
  echo  [LOI] Khong chep duoc file sang %DST%.
  pause
  exit /b 1
)

echo.
echo  Dang dua kho game len Vercel...
echo.
cd /d "%DST%"
call vercel deploy --prod --yes %SCOPE%
if errorlevel 1 (
  echo.
  echo  [LOI] Deploy khong thanh cong. Thu chay "vercel login" roi chay lai file nay.
  pause
  exit /b 1
)

echo.
echo  XONG. Kho game: https://game.trishteam.io.vn
echo    Dai Viet Su Ky   : https://game.trishteam.io.vn/dai-viet-su-ky/
echo    Nha Hang Vui Ve  : https://game.trishteam.io.vn/nha-hang/
echo    Noi Hinh Tuoi Tho: https://game.trishteam.io.vn/noi-hinh/
echo  (Link cu /huyet-khuc-vo-lam/ tu chuyen sang Dai Viet Su Ky.)
echo.
pause
