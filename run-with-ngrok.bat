@echo off
REM Run Frontend and Backend with ngrok exposure
REM This batch script builds React frontend and starts backend

cd /d "%~dp0"

echo.
echo ====================================================================
echo   House Price Prediction - Frontend + Backend with ngrok
echo ====================================================================
echo.

REM Step 1: Build React frontend
echo [1/3] Building React frontend...
cd house-price-ui
call npm run build
if %errorlevel% neq 0 (
    echo Error: React build failed
    exit /b 1
)
echo OK - React build completed
cd ..

REM Step 2: Start backend
echo.
echo [2/3] Starting backend server...
echo Activating Python virtual environment...

call myvenv\Scripts\activate.bat
if %errorlevel% neq 0 (
    echo Error: Failed to activate virtual environment
    exit /b 1
)
echo OK - Virtual environment activated

echo.
echo [3/3] Starting uvicorn backend on port 8000...
echo Backend will serve React UI + expose /predict API

start "House Price Backend" python -m uvicorn backend:app --reload --host 127.0.0.1 --port 8000

timeout /t 3 /nobreak

echo.
echo ====================================================================
echo   Ready to expose with ngrok!
echo ====================================================================
echo.
echo Backend is running at: http://127.0.0.1:8000
echo React UI at: http://127.0.0.1:8000
echo API endpoint: http://127.0.0.1:8000/predict
echo API docs: http://127.0.0.1:8000/docs
echo.
echo TO EXPOSE WITH NGROK, run in another terminal:
echo   ngrok http 127.0.0.1:8000
echo.
echo Then open the HTTPS URL that ngrok provides.
echo ====================================================================
echo.
pause
