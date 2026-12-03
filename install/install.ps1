# BayLeaf in Chrome: install and auto-update for Windows.
#
#   Install:    irm https://github.com/OswaldSnook/bayleaf-in-chrome/releases/latest/download/install.ps1 | iex
#   Uninstall:  & ([scriptblock]::Create((irm https://github.com/OswaldSnook/bayleaf-in-chrome/releases/latest/download/install.ps1))) -Uninstall
#
# It downloads the latest release from GitHub, checks its SHA-256, and puts the extension in
# %LOCALAPPDATA%\BayLeafInChrome\extension. A daily scheduled task (your user only, no admin)
# runs this script again and swaps in new releases; the open side panel then reloads itself.
# Chrome only auto-updates Web Store extensions, which is why this script exists.
param(
  [switch]$Update,          # used by the scheduled task: quiet, and only when something is newer
  [switch]$NoAutoUpdate,    # install without the daily task
  [switch]$Uninstall
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # Invoke-WebRequest is very slow with the progress bar
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$Repo = 'OswaldSnook/bayleaf-in-chrome'
$Root = Join-Path $env:LOCALAPPDATA 'BayLeafInChrome'
$Ext = Join-Path $Root 'extension'
$Task = 'BayLeaf in Chrome updater'
$Log = Join-Path $Root 'update.log'

function Say($text) { if (-not $Update) { Write-Host $text } }
function Write-Log($text) {
  New-Item -ItemType Directory -Force $Root | Out-Null
  Add-Content -Path $Log -Value ("{0:u} {1}" -f (Get-Date), $text) -Encoding utf8
}
function Get-InstalledVersion {
  $m = Join-Path $Ext 'manifest.json'
  if (Test-Path $m) { (Get-Content $m -Raw | ConvertFrom-Json).version } else { $null }
}

if ($Uninstall) {
  schtasks /Delete /TN $Task /F 2>$null | Out-Null
  if (Test-Path $Root) { Remove-Item -Recurse -Force $Root }
  Write-Host 'Removed the updater and the files. In Chrome, open chrome://extensions and remove BayLeaf in Chrome.'
  return
}

try {
  $headers = @{ 'User-Agent' = 'bayleaf-in-chrome-installer'; Accept = 'application/vnd.github+json' }
  $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -Headers $headers
  $tag = [string]$rel.tag_name
  if ($tag -notmatch '^v?\d+(\.\d+){1,3}$') { throw "Unexpected release tag '$tag'." }
  $version = $tag -replace '^v', ''
  $installed = Get-InstalledVersion

  if ($installed -eq $version) {
    Say "BayLeaf in Chrome $version is already installed in $Ext"
  } else {
    $zip = $rel.assets | Where-Object { $_.name -like 'bayleaf-in-chrome-*.zip' } | Select-Object -First 1
    $sums = $rel.assets | Where-Object { $_.name -eq 'SHA256SUMS.txt' } | Select-Object -First 1
    if (-not $zip -or -not $sums) { throw "Release $tag is missing its zip or SHA256SUMS.txt." }

    $tmp = Join-Path ([IO.Path]::GetTempPath()) ("bayleaf-" + [guid]::NewGuid())
    New-Item -ItemType Directory -Force $tmp | Out-Null
    try {
      Say "Downloading BayLeaf in Chrome $version..."
      $zipPath = Join-Path $tmp $zip.name
      Invoke-WebRequest -Uri $zip.browser_download_url -OutFile $zipPath -UseBasicParsing -Headers $headers
      $sumText = (Invoke-WebRequest -Uri $sums.browser_download_url -UseBasicParsing -Headers $headers).Content
      if ($sumText -is [byte[]]) { $sumText = [Text.Encoding]::UTF8.GetString($sumText) }
      $line = ($sumText -split "`n") | Where-Object { $_ -match ("\s\*?" + [regex]::Escape($zip.name) + '\s*$') } | Select-Object -First 1
      if (-not $line) { throw "SHA256SUMS.txt has no line for $($zip.name)." }
      $expected = ($line -split '\s+')[0].ToLower()
      $actual = (Get-FileHash -Algorithm SHA256 $zipPath).Hash.ToLower()
      if ($expected -ne $actual) { throw "Checksum mismatch for $($zip.name); nothing was changed." }

      $stage = Join-Path $tmp 'extension'
      Expand-Archive -Path $zipPath -DestinationPath $stage -Force
      $m = Join-Path $stage 'manifest.json'
      if (-not (Test-Path $m)) { throw 'The release zip has no manifest.json at its root.' }
      if ((Get-Content $m -Raw | ConvertFrom-Json).version -ne $version) { throw "The zip's manifest version does not match $tag." }

      # Mirror into the same folder Chrome already loads, so the extension keeps its identity.
      New-Item -ItemType Directory -Force $Ext | Out-Null
      robocopy $stage $Ext /MIR /NFL /NDL /NJH /NJS /NP | Out-Null
      if ($LASTEXITCODE -ge 8) { throw "Copying files failed (robocopy $LASTEXITCODE)." }
      $global:LASTEXITCODE = 0
    } finally {
      Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
    }
    if ($installed) { Say "Updated BayLeaf in Chrome $installed -> $version." } else { Say "Installed BayLeaf in Chrome $version." }
    Write-Log "installed $version (was $(if ($installed) { $installed } else { 'none' }))"
  }

  # Keep a copy of this script for the scheduled task, from the same release.
  $self = $rel.assets | Where-Object { $_.name -eq 'install.ps1' } | Select-Object -First 1
  $updater = Join-Path $Root 'update.ps1'
  if ($self) { Invoke-WebRequest -Uri $self.browser_download_url -OutFile $updater -UseBasicParsing -Headers $headers }

  if (-not $Update -and -not $NoAutoUpdate -and (Test-Path $updater)) {
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' `
      -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$updater`" -Update"
    $trigger = New-ScheduledTaskTrigger -Daily -At '12:00'
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
    Register-ScheduledTask -TaskName $Task -Action $action -Trigger $trigger -Settings $settings `
      -Description 'Checks GitHub once a day for a new BayLeaf in Chrome release and installs it.' -Force | Out-Null
    Say 'Auto-update is on: a daily task checks GitHub for new releases (runs late if the computer was off).'
  }

  if (-not $Update -and -not $installed) {
    Set-Clipboard -Value $Ext
    Write-Host ''
    Write-Host 'One last step, in Chrome (only needed once):'
    Write-Host '  1. Open chrome://extensions and turn on Developer mode (top right).'
    Write-Host '  2. Click "Load unpacked" and choose this folder (its path is on your clipboard):'
    Write-Host "     $Ext"
    Write-Host '  3. Pin BayLeaf, then open it with Alt+B.'
  }
} catch {
  if ($Update) { Write-Log "update failed: $($_.Exception.Message)" } else { throw }
}
