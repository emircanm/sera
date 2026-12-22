@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo ==================================================
echo   S.E.R.A. - Segmentasyon ve Erken Risk Analizi
echo ==================================================

if exist ".venv\Scripts\python.exe" goto MENU

echo [S.E.R.A.] Python sanal ortami olusturuluyor...
py -3.12 -m venv .venv 2>nul
if not exist ".venv\Scripts\python.exe" python -m venv .venv
if not exist ".venv\Scripts\python.exe" goto VENV_ERROR

echo [S.E.R.A.] Bagimliliklar yukleniyor...
.venv\Scripts\python.exe -m pip install --upgrade pip
.venv\Scripts\python.exe -m pip install -r requirements.txt
goto MENU

:VENV_ERROR
echo [HATA] Python 3.12 bulunamadi. Lutfen Python 3.12 kurup tekrar deneyin.
pause
exit /b 1

:MENU
echo.
echo ==================================================
echo Calistirma modunu secin:
echo   [1] Yerel Mod (Sadece bu bilgisayar - http://127.0.0.1:8000)
echo   [2] Yerel Ag Modu (Ayni Wi-Fi cihazlari - 0.0.0.0:8000)
echo   [3] Canli Mobil Kamera Modu (Cloudflare HTTPS Tuneli)
echo   [4] Calisan Sunucu ve Tuneli Durdur / Yeniden Baslat
echo   [5] Cikis
echo ==================================================
set "SECIM=1"
set /p "SECIM=Seciminiz [1/2/3/4/5] (Varsayilan: 1): "

if "%SECIM%"=="1" goto MOD1
if "%SECIM%"=="2" goto MOD2
if "%SECIM%"=="3" goto MOD3
if "%SECIM%"=="4" goto MOD4
if "%SECIM%"=="5" goto CIKIS
echo [UYARI] Gecersiz secim. Lutfen 1 ile 5 arasinda bir deger girin.
goto MENU

:MOD1
echo.
echo [S.E.R.A.] Eski surecler kontrol ediliyor...
call :STOP_SILENT
echo [S.E.R.A.] Yerel Mod ayri pencerede baslatiliyor: http://127.0.0.1:8000
start "SERA Backend" cmd /k .venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:8000"
goto MENU

:MOD2
echo.
echo [S.E.R.A.] Eski surecler kontrol ediliyor...
call :STOP_SILENT
echo [S.E.R.A.] Yerel Ag Modu ayri pencerede baslatiliyor (0.0.0.0:8000)...
echo Ayni Wi-Fi agindaki telefon veya bilgisayardan erisim adresleri:
powershell -NoProfile -Command "Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | ForEach-Object { Write-Host ('  -> http://' + $_.IPAddress + ':8000') }"
echo.
start "SERA Backend" cmd /k .venv\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:8000"
goto MENU

:MOD3
echo.
where cloudflared >nul 2>nul
if errorlevel 1 goto NO_CLOUDFLARED
echo [S.E.R.A.] Eski surecler kontrol ediliyor...
call :STOP_SILENT
echo [S.E.R.A.] Backend ve Cloudflare HTTPS tuneli ayri pencerelerde baslatiliyor...
echo Acilan Cloudflare penceresindeki https://*.trycloudflare.com adresini telefonunuzdan acin.
start "SERA Backend" cmd /k .venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
timeout /t 2 /nobreak >nul
start "SERA Cloudflare Tunel" cmd /k cloudflared tunnel --url http://127.0.0.1:8000 --protocol http2
goto MENU

:NO_CLOUDFLARED
echo [UYARI] Sistemde cloudflared kurulu degil.
echo Kurmak icin asagidaki komutu PowerShell veya Komut Istemi'nde calistirin:
echo   winget install --id Cloudflare.cloudflared
pause
goto MENU

:MOD4
echo.
call :STOP_SILENT
echo [S.E.R.A.] Sunucu ve tunel durduruldu.
goto MENU

:STOP_SILENT
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8000" ^| findstr "LISTENING"') do if not "%%a"=="0" taskkill /F /PID %%a >nul 2>nul
taskkill /F /IM cloudflared.exe >nul 2>nul
exit /b 0

:CIKIS
endlocal
exit /b 0
