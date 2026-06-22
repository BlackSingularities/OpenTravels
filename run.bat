@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
title Travels 2.0 - Launcher
cd /d "%~dp0"

echo.
echo  ================================================
echo    Travels 2.0 - Uruchamianie aplikacji
echo  ================================================
echo.

:: Sprawdz czy venv istnieje
if not exist "%~dp0backend\venv\Scripts\python.exe" (
    echo  BLAD: Nie znaleziono venv!
    echo  Stworz srodowisko wirtualne: cd backend ^& python -m venv venv
    echo.
    pause
    exit /b 1
)

:: Sprawdz czy npm jest dostepny
where npm >nul 2>&1
if %errorlevel% neq 0 (
    echo  BLAD: npm nie jest zainstalowany lub niedostepny w PATH!
    echo  Zainstaluj Node.js ze strony https://nodejs.org
    echo.
    pause
    exit /b 1
)

set "BACKEND_DIR=%~dp0backend"
set "FRONTEND_DIR=%~dp0frontend"
set PYEXE="%~dp0backend\venv\Scripts\python.exe"

:: ------------------------------------------------
:: Zamknij poprzednie instancje
:: ------------------------------------------------
echo [*] Zamykanie poprzednich instancji...

taskkill /F /FI "WINDOWTITLE eq Travels-Backend" >nul 2>&1
taskkill /F /FI "WINDOWTITLE eq Travels-Frontend" >nul 2>&1

FOR /F "tokens=5" %%i IN ('netstat -aon 2^>nul ^| findstr ":8000 " ^| findstr "LISTENING"') DO (
    taskkill /F /PID %%i >nul 2>&1
)
FOR /F "tokens=5" %%i IN ('netstat -aon 2^>nul ^| findstr ":5173 " ^| findstr "LISTENING"') DO (
    taskkill /F /PID %%i >nul 2>&1
)
timeout /t 1 /nobreak >nul

:: ------------------------------------------------
:: Instalowanie zaleznosci backendu
:: ------------------------------------------------
echo [1/4] Instalowanie zaleznosci backendu (pip)...
%PYEXE% -m pip install -r "%BACKEND_DIR%\requirements.txt" -q
if %errorlevel% neq 0 (
    echo.
    echo  BLAD: pip install nie powiodl sie!
    echo  Sprawdz plik backend\requirements.txt
    echo.
    pause
    exit /b 1
)
echo         OK

:: ------------------------------------------------
:: Instalowanie zaleznosci frontendu
:: ------------------------------------------------
echo [2/4] Instalowanie zaleznosci frontendu (npm)...
cd /d "%FRONTEND_DIR%"
call npm install
if %errorlevel% neq 0 (
    echo.
    echo  BLAD: npm install nie powiodl sie!
    echo  Sprawdz polaczenie z internetem lub plik package.json
    cd /d "%~dp0"
    pause
    exit /b 1
)
cd /d "%~dp0"
echo         OK

:: ------------------------------------------------
:: Uruchamianie backendu
:: ------------------------------------------------
echo [3/4] Uruchamianie backendu (http://localhost:8000)...
start "Travels-Backend" /D "%BACKEND_DIR%" cmd /k "%PYEXE% run.py"
timeout /t 4 /nobreak >nul

:: ------------------------------------------------
:: Uruchamianie frontendu
:: ------------------------------------------------
echo [4/4] Uruchamianie frontendu (http://localhost:5173)...
start "Travels-Frontend" /D "%FRONTEND_DIR%" cmd /k npm run dev
timeout /t 5 /nobreak >nul

:: ------------------------------------------------
:: Otworz przegladarke
:: ------------------------------------------------
echo.
echo  ================================================
echo    Otwieranie: http://localhost:5173
echo  ================================================
start http://localhost:5173

echo.
echo  Aplikacja uruchomiona!
echo  Backend:  http://localhost:8000
echo  Frontend: http://localhost:5173
echo.
echo  Uzyj stop.bat aby zamknac aplikacje.
echo.
endlocal
