# Run Frontend and Backend with ngrok exposure
# This script builds the React frontend, starts the backend, and exposes via ngrok

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

# Colors for output
function Write-Success { Write-Host $args -ForegroundColor Green }
function Write-Info { Write-Host $args -ForegroundColor Cyan }
function Write-Warning { Write-Host $args -ForegroundColor Yellow }

Write-Info "╔════════════════════════════════════════════════════════════════╗"
Write-Info "║  House Price Prediction - Frontend + Backend with ngrok       ║"
Write-Info "╚════════════════════════════════════════════════════════════════╝"

# Step 1: Build React frontend
Write-Info "`n[1/3] Building React frontend..."
Set-Location (Join-Path $Root "house-price-ui")
npm run build
if ($LASTEXITCODE -ne 0) {
    Write-Host "✗ React build failed" -ForegroundColor Red
    exit 1
}
Write-Success "✓ React build completed"

# Step 2: Activate Python virtual environment and start backend
Set-Location $Root
Write-Info "`n[2/3] Starting backend server..."
Write-Info "Activating Python virtual environment..."

# Check if virtual environment exists
$activateScript = Join-Path $Root "myvenv\Scripts\Activate.ps1"
if (!(Test-Path $activateScript)) {
    Write-Host "✗ Virtual environment not found at $activateScript" -ForegroundColor Red
    exit 1
}

# Activate venv (this runs in current process)
& $activateScript
Write-Success "✓ Virtual environment activated"

Write-Info "`n[3/3] Starting uvicorn backend on port 8000..."
Write-Info "Backend will serve React UI + expose /predict API"
Write-Info ""

# Start uvicorn in background
$backendProcess = Start-Process -NoNewWindow -PassThru -FilePath "python" -ArgumentList `
    "-m", "uvicorn", "backend:app", "--reload", "--host", "127.0.0.1", "--port", "8000"

Start-Sleep -Seconds 3

# Check if process is still running
if ($null -eq $backendProcess -or $backendProcess.HasExited) {
    Write-Host "✗ Backend failed to start" -ForegroundColor Red
    exit 1
} else {
    Write-Success "✓ Backend started (PID: $($backendProcess.Id))"
}

# Step 4: Expose with ngrok
Write-Info "`n" 
Write-Info "╔════════════════════════════════════════════════════════════════╗"
Write-Info "║  Ready to expose with ngrok!                                  ║"
Write-Info "╚════════════════════════════════════════════════════════════════╝"
Write-Info ""
Write-Info "Choose your ngrok exposure method:"
Write-Info ""
Write-Info "Option 1: Single ngrok tunnel (Recommended - Frontend + Backend together)"
Write-Info "  Command: ngrok http 127.0.0.1:8000"
Write-Info ""
Write-Info "Option 2: Separate ngrok tunnels (if you want independent URLs):"
Write-Info "  Backend: ngrok http 127.0.0.1:8000 --region us"
Write-Info ""
Write-Info "Backend is running at: http://127.0.0.1:8000"
Write-Info "React UI at: http://127.0.0.1:8000"
Write-Info "API endpoint: http://127.0.0.1:8000/predict"
Write-Info "API docs: http://127.0.0.1:8000/docs"
Write-Info ""
Write-Info "Backend process ID: $($backendProcess.Id)"
Write-Info ""
Write-Warning "Keep this window open. Press Ctrl+C to stop the backend."
Write-Info ""

# Keep the script running
while ($true) {
    Start-Sleep -Seconds 1
    if ($backendProcess.HasExited) {
        Write-Warning "Backend process has stopped."
        break
    }
}
