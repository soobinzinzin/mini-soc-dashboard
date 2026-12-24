param(
    [switch]$CheckOnly
)

$ErrorActionPreference = "Continue"
Set-Location (Split-Path -Parent $PSScriptRoot)

function Show-Status {
    Write-Host "`n=== KIEM TRA 13 CONTAINERS & HEALTH ===" -ForegroundColor Cyan
    docker compose up -d | Out-Null
    docker compose ps --format "table {{.Name}}\t{{.State}}\t{{.Status}}"
    Write-Host "`nAPI /health:" -ForegroundColor Cyan
    curl.exe -s http://localhost:8000/health
    Write-Host ""
}

function Run-HQ {
    Write-Host "`n[1] Site HQ: SYN Port Scan (2 bursts, 10s correlation -> OPEN alert_count=2)" -ForegroundColor Yellow
    docker exec attacker bash -c "nmap -sS -p 1-100 victim-hq; sleep 4; nmap -sS -p 1-100 victim-hq"
}

function Run-ServerFarm {
    Write-Host "`n[2] Site Server Farm: ICMP Flood (MEDIUM -> no Telegram spam)" -ForegroundColor Yellow
    docker exec attacker ping -f -c 200 victim-serverfarm
}

function Run-DMZ {
    Write-Host "`n[3] Site DMZ: SSH Brute Force (CRITICAL -> instant Telegram alert)" -ForegroundColor Yellow
    docker exec attacker timeout 10 hydra -I -l demo -P /usr/share/wordlists/rockyou.txt ssh://victim-dmz -t 4
}

function Run-Security {
    Write-Host "`n[4] Security Guard Check (Expected: DELETE:403 NOKEY:401)" -ForegroundColor Yellow
    curl.exe -s -o NUL -w "DELETE:%{http_code} " -X DELETE http://localhost:8000/api/v1/telemetry
    curl.exe -s -o NUL -w "NOKEY:%{http_code}`n" -X POST -H "Content-Type: application/json" -d "{}" http://localhost:8000/api/v1/telemetry
}

if ($CheckOnly) {
    Write-Host "demo_live.ps1 syntax OK"
    exit 0
}

while ($true) {
    Write-Host "`n================ MINI-SOC LIVE DEMO MENU ================" -ForegroundColor Green
    Write-Host "  [1] Buoc 1: HQ SYN Port Scan (gop 2 dot -> alert_count=2)"
    Write-Host "  [2] Buoc 2: Server Farm ICMP Flood (MEDIUM, khong spam)"
    Write-Host "  [3] Buoc 3: DMZ SSH Brute Force (CRITICAL + Telegram)"
    Write-Host "  [4] Buoc 4: Kiem tra bao mat API (DELETE:403, NOKEY:401)"
    Write-Host "  [A] Chay lien tuc Buoc 1 -> 2 -> 3"
    Write-Host "  [S] Bat 13 container & kiem tra /health"
    Write-Host "  [Q] Thoat"
    $choice = Read-Host "Chon phim (1/2/3/4/A/S/Q)"
    switch ($choice.ToUpper()) {
        "1" { Run-HQ }
        "2" { Run-ServerFarm }
        "3" { Run-DMZ }
        "4" { Run-Security }
        "A" { Run-HQ; Start-Sleep -Seconds 2; Run-ServerFarm; Start-Sleep -Seconds 2; Run-DMZ }
        "S" { Show-Status }
        "Q" { break }
        default { Write-Host "Chon lai: 1, 2, 3, 4, A, S, hoac Q" -ForegroundColor Red }
    }
}
