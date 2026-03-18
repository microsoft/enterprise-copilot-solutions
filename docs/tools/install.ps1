#Requires -Version 5.1
<#
.SYNOPSIS
    Install Jekyll dependencies for the docs site (Windows).
.DESCRIPTION
    Installs Ruby (via winget or chocolatey), Bundler, and runs bundle install.
.EXAMPLE
    pwsh docs/tools/install.ps1
#>

$ErrorActionPreference = 'Stop'

Push-Location (Split-Path $PSScriptRoot)

Write-Host '==> Checking prerequisites...' -ForegroundColor Cyan

# --- Ruby ---
$ruby = Get-Command ruby -ErrorAction SilentlyContinue
if (-not $ruby) {
    Write-Host '    Ruby not found. Attempting install via winget...'
    $winget = Get-Command winget -ErrorAction SilentlyContinue
    if ($winget) {
        winget install RubyInstallerTeam.Ruby.3.2 --accept-package-agreements --accept-source-agreements
        # Refresh PATH
        $env:Path = [System.Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
                     [System.Environment]::GetEnvironmentVariable('Path', 'User')
    } else {
        Write-Host '    winget not available. Please install Ruby 3.2 manually:' -ForegroundColor Yellow
        Write-Host '    https://rubyinstaller.org/downloads/' -ForegroundColor Yellow
        Pop-Location
        exit 1
    }
} else {
    Write-Host "    Ruby $((ruby -v).Split(' ')[1]): OK"
}

# --- Bundler ---
$bundler = gem list bundler -i 2>$null
if ($bundler -ne 'true') {
    Write-Host '    Installing Bundler...'
    gem install bundler
} else {
    Write-Host '    Bundler: OK'
}

# --- Bundle install ---
Write-Host '==> Installing gems...' -ForegroundColor Cyan
bundle install --quiet

Write-Host ''
Write-Host "==> Done. Run 'pwsh docs/tools/run.ps1' to start the local server." -ForegroundColor Green

Pop-Location
