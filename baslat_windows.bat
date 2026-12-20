@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

echo [S.E.R.A.] Baslatiliyor...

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

echo [S.E.R.A.] Tarayici 2 saniye icinde acilacak: http://127.0.0.1:8000
start /b cmd /c "timeout /t 2 /nobreak >nul && start \"\" \"http://127.0.0.1:8000\""

.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
endlocal
