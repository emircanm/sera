@echo off
setlocal EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"

echo ==================================================
echo   S.E.R.A. - Segmentasyon ve Erken Risk Analizi
echo ==================================================

if not exist ".venv\Scripts\python.exe" (
    echo [S.E.R.A.] Python sanal ortami olusturuluyor...
    py -3.12 -m venv .venv 2>nul
    if errorlevel 1 (
        python -m venv .venv
    )
    if not exist ".venv\Scripts\python.exe" (
        echo [HATA] Python 3.12 bulunamadi. Lutfen Python 3.12 kurup tekrar deneyin.
        pause
        exit /b 1
    )
    echo [S.E.R.A.] Bagimliliklar yukleniyor...
    .venv\Scripts\python.exe -m pip install --upgrade pip
    .venv\Scripts\python.exe -m pip install -r requirements.txt
)

:MENU
echo.
echo Calistirma modunu secin:
echo   [1] Yerel Mod (Sadece bu bilgisayar - http://127.0.0.1:8000)
echo   [2] Yerel Ag Modu (Ayni Wi-Fi cihazlari - 0.0.0.0:8000)
echo   [3] Canli Mobil Kamera Modu (Cloudflare HTTPS Tuneli)
echo   [4] Calisan Sunucu ve Tuneli Durdur / Yeniden Baslat
echo.
set "SECIM=1"
set /p "SECIM=Seciminiz [1/2/3/4] (Varsayilan: 1): "

if "%SECIM%"=="2" goto :LAN_MODE
if "%SECIM%"=="3" goto :TUNNEL_MODE
if "%SECIM%"=="4" goto :STOP_SERVICES
goto :LOCAL_MODE

:LOCAL_MODE
echo.
echo [S.E.R.A.] Yerel Mod baslatiliyor: http://127.0.0.1:8000
start "" "http://127.0.0.1:8000"
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
goto :END

:LAN_MODE
echo.
echo [S.E.R.A.] Yerel Ag Modu baslatiliyor (0.0.0.0:8000)...
echo Ayni Wi-Fi agindaki telefon veya bilgisayardan erisim adresleri:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do (
    set "IP=%%a"
    set "IP=!IP: =!"
    echo   -> http://!IP!:8000
)
echo.
start "" "http://127.0.0.1:8000"
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
goto :END

:TUNNEL_MODE
echo.
where cloudflared >nul 2>nul
if errorlevel 1 (
    echo [UYARI] Sistemde cloudflared kurulu degil.
    echo Kurmak icin asagidaki komutu PowerShell veya Komut Istemi'nde calistirin:
    echo   winget install --id Cloudflare.cloudflared
    echo.
    pause
    goto :MENU
)
echo [S.E.R.A.] Cloudflare HTTPS tuneli ayri pencerede aciliyor...
echo Acilan yeni penceredeki https://*.trycloudflare.com adresini telefonunuzdan acin.
echo.
start "S.E.R.A. Cloudflare Tuneli" cmd /k cloudflared tunnel --protocol http2 --url http://127.0.0.1:8000
.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
goto :END

:STOP_SERVICES
echo.
echo [S.E.R.A.] 8000 portunu dinleyen sunucu ve cloudflared surecleri sonlandiriliyor...
set "STOPPED_PORT=0"
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":8000" ^| findstr "LISTENING"') do (
    if not "%%p"=="0" (
        taskkill /F /PID %%p >nul 2>nul
        if not errorlevel 1 (
            echo   - Port 8000 PID %%p durduruldu.
            set "STOPPED_PORT=1"
        )
    )
)
if "!STOPPED_PORT!"=="0" (
    echo   - 8000 portunda calisan sunucu bulunamadi.
)
taskkill /F /IM cloudflared.exe >nul 2>nul
if not errorlevel 1 (
    echo   - cloudflared.exe tuneli durduruldu.
) else (
    echo   - Calisan cloudflared.exe sureci bulunamadi.
)
echo [S.E.R.A.] Temizlik tamamlandi. Ana menuye donuluyor...
goto :MENU

:END
endlocal
