<#
.SYNOPSIS
  West Haven MariaDB Backup Script for Windows Task Scheduler (Stage 6)
.DESCRIPTION
  Runs mysqldump, compresses to .zip, retains 7 daily + 4 weekly backups,
  copies off-VPS with rclone, and reports status to The Telegraph Bot API.
  Schedule in Windows Task Scheduler every 6 hours + before scheduled restarts.
#>

param(
  [string]$DbHost = "127.0.0.1",
  [int]$DbPort = 3306,
  [string]$DbUser = "root",
  [string]$DbPassword = $env:WH_DB_PASSWORD,
  [string]$DbName = "westhaven",
  [string]$MysqlDumpPath = "C:\xampp\mysql\bin\mysqldump.exe",
  [string]$BackupRoot = "C:\Backups\WestHaven",
  [string]$RcloneRemote = "", # e.g. "gdrive:WestHavenBackups"
  [string]$BotApiUrl = "http://127.0.0.1:3001/api/backup/report",
  [string]$BridgeSecret = $env:WH_BRIDGE_SECRET
)

$ErrorActionPreference = "Stop"
$dailyDir = Join-Path $BackupRoot "daily"
$weeklyDir = Join-Path $BackupRoot "weekly"
New-Item -ItemType Directory -Force -Path $dailyDir, $weeklyDir | Out-Null

$stamp = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
$sqlFile = Join-Path $dailyDir "${DbName}_${stamp}.sql"
$zipFile = "${sqlFile}.zip"

function Report-Backup($success, $filename, $sizeMb, $errText) {
  if ([string]::IsNullOrWhiteSpace($BridgeSecret)) { return }
  try {
    $body = @{
      success = $success
      filename = $filename
      sizeMb = $sizeMb
      error = $errText
    } | ConvertTo-Json
    Invoke-RestMethod -Uri $BotApiUrl -Method Post -Headers @{ "X-WH-Secret" = $BridgeSecret } -ContentType "application/json" -Body $body | Out-Null
  } catch {
    Write-Warning "Failed to report backup to bot API: $_"
  }
}

try {
  $args = @("-h", $DbHost, "-P", $DbPort, "-u", $DbUser, "--single-transaction", "--routines", "--triggers", $DbName, "--result-file=$sqlFile")
  if (-not [string]::IsNullOrWhiteSpace($DbPassword)) {
    $env:MYSQL_PWD = $DbPassword
  }

  & $MysqlDumpPath @args
  if ($LASTEXITCODE -ne 0) { throw "mysqldump exited with code $LASTEXITCODE" }

  Compress-Archive -Path $sqlFile -DestinationPath $zipFile -Force
  Remove-Item $sqlFile -Force

  # Weekly snapshot on Sundays
  if ((Get-Date).DayOfWeek -eq [DayOfWeek]::Sunday) {
    Copy-Item $zipFile (Join-Path $weeklyDir (Split-Path $zipFile -Leaf)) -Force
  }

  # Retention: keep 7 days of daily backups, 4 weeks of weekly backups
  Get-ChildItem $dailyDir -Filter "*.zip" | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-7) } | Remove-Item -Force
  Get-ChildItem $weeklyDir -Filter "*.zip" | Sort-Object LastWriteTime -Descending | Select-Object -Skip 4 | Remove-Item -Force

  # Off-VPS copy via rclone (if configured)
  if (-not [string]::IsNullOrWhiteSpace($RcloneRemote)) {
    & rclone copy $BackupRoot $RcloneRemote --transfers 2
    if ($LASTEXITCODE -ne 0) { throw "rclone exited with code $LASTEXITCODE" }
  }

  $sizeMb = [math]::Round((Get-Item $zipFile).Length / 1MB, 2)
  Report-Backup $true (Split-Path $zipFile -Leaf) $sizeMb $null
  Write-Host "Backup complete: $zipFile ($sizeMb MB)"
} catch {
  Report-Backup $false (Split-Path $zipFile -Leaf) 0 $_.Exception.Message
  throw
} finally {
  $env:MYSQL_PWD = $null
}
