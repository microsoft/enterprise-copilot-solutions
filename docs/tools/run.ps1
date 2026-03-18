#Requires -Version 5.1
<#
.SYNOPSIS
    Run a local Jekyll dev server with live reload (Windows).
.PARAMETER Host
    Host to bind to (default: 127.0.0.1).
.PARAMETER Production
    Build in production mode.
.EXAMPLE
    pwsh docs/tools/run.ps1
    pwsh docs/tools/run.ps1 -Host 0.0.0.0 -Production
#>

param(
    [string]$HostName = '127.0.0.1',
    [switch]$Production
)

Push-Location (Split-Path $PSScriptRoot)

$cmd = "bundle exec jekyll serve --livereload -H $HostName"

if ($Production) {
    $env:JEKYLL_ENV = 'production'
}

Write-Host "`n> $cmd`n" -ForegroundColor Cyan
Invoke-Expression $cmd

Pop-Location
