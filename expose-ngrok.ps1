# Rebuilds the React bundle (predictions use relative /predict — same hostname as uvicorn/ngrok).
# Start uvicorn FIRST, then run this, then expose port 8000 with ngrok.
#
#   uvicorn backend:app --reload --host 127.0.0.1 --port 8000
#   .\expose-ngrok.ps1
#   ngrok http 127.0.0.1:8000

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location (Join-Path $Root "house-price-ui")
npm run build
Write-Host "`nOpen the HTTPS URL ngrok assigns to 127.0.0.1:8000 (UI + POST /predict on same origin)." -ForegroundColor Cyan
Write-Host "Command: ngrok http 127.0.0.1:8000`n"
