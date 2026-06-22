@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
title Travels 2.0 - Zatrzymywanie

echo.
echo  ================================================
echo    Travels 2.0 - Zamykanie aplikacji
echo  ================================================
echo.

:: Zamknij po tytule okna
echo [*] Zamykanie okien aplikacji...
taskkill /F /FI "WINDOWTITLE eq Travels-Backend" >nul 2>&1
taskkill /F /FI "WINDOWTITLE eq Travels-Frontend" >nul 2>&1

:: Zabij procesy trzymajace porty (backup)
echo [*] Zwalnianie portow 8000 i 5173...

set "KILLED=0"

FOR /F "tokens=5" %%i IN ('netstat -aon 2^>nul ^| findstr ":8000 " ^| findstr "LISTENING"') DO (
    taskkill /F /PID %%i >nul 2>&1
    if not errorlevel 1 (
        echo     Zamknieto proces na porcie 8000 (PID: %%i^)
        set "KILLED=1"
    )
)

FOR /F "tokens=5" %%i IN ('netstat -aon 2^>nul ^| findstr ":5173 " ^| findstr "LISTENING"') DO (
    taskkill /F /PID %%i >nul 2>&1
    if not errorlevel 1 (
        echo     Zamknieto proces na porcie 5173 (PID: %%i^)
        set "KILLED=1"
    )
)

echo.
echo  Aplikacja zostala zamknieta.
echo.
timeout /t 2 /nobreak >nul
endlocal
