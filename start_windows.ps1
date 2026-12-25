<#
.SYNOPSIS
    Starts all three KrishiLink platform services on Windows:
      1. ML & OR-Tools Worker (port 8001)
      2. Core FastAPI Gateway  (port 8000)
      3. Vite React Frontend   (port 5173)
#>

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PythonExe = Join-Path $RootDir ".venv\Scripts\python.exe"

if (-not (Test-Path $PythonExe)) {
    Write-Error "Python virtualenv not found at $PythonExe. Run 'python -m venv .venv' first."
}

# Ensure Node.js is on PATH if installed in default location
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    if (Test-Path "C:\Program Files\nodejs\npm.cmd") {
        $env:Path = "C:\Program Files\nodejs;" + $env:Path
    } else {
        Write-Error "Node.js / npm not found in PATH or C:\Program Files\nodejs."
    }
}

Write-Host "Starting KrishiLink Full-Stack Platform..." -ForegroundColor Green

# 1. Start ML & OR-Tools Worker (port 8001)
$mlCmd = "Set-Location '$RootDir\krishilink-ml'; & '$PythonExe' -m uvicorn integration.api_server:app --host 127.0.0.1 --port 8001"
Start-Process powershell -ArgumentList "-NoExit", "-ExecutionPolicy", "Bypass", "-Command", $mlCmd -WindowStyle Normal

# 2. Start Core FastAPI Backend Gateway (port 8000, modular app.main:app)
$apiCmd = "Set-Location '$RootDir\services\api'; `$env:ML_SERVICE_URL='http://127.0.0.1:8001'; & '$PythonExe' -m app.seed_local; & '$PythonExe' -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"
Start-Process powershell -ArgumentList "-NoExit", "-ExecutionPolicy", "Bypass", "-Command", $apiCmd -WindowStyle Normal

# 3. Start Vite Frontend (port 5173)
$webCmd = "Set-Location '$RootDir'; `$env:Path='C:\Program Files\nodejs;' + `$env:Path; npm.cmd run dev -- --port 5173"
Start-Process powershell -ArgumentList "-NoExit", "-ExecutionPolicy", "Bypass", "-Command", $webCmd -WindowStyle Normal

Write-Host ""
Write-Host "All 3 services launched:" -ForegroundColor Cyan
Write-Host "  - ML & OR-Tools Worker : http://127.0.0.1:8001/health"
Write-Host "  - Core API Gateway     : http://localhost:8000/docs"
Write-Host "  - Vite Frontend        : http://localhost:5173"
Write-Host ""
Write-Host "Sample logins (password 123456):" -ForegroundColor Yellow
Write-Host "  Buyer: 9876543201 | Farmer: 9876543202 | Driver: 9876543203"
Write-Host "  Admin and hub staff logins are private to this computer: services\api\krishilink.staff-logins.txt"
