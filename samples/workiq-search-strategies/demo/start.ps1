# Starts the demo locally (127.0.0.1). No secrets here: configuration comes from .env.local.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path node_modules)) { npm ci }
if (-not (Test-Path public/fluent.js)) { npm run build }
if (-not (Test-Path .env.local)) { Write-Warning '.env.local is missing: the UI will list the missing settings (copy .env.example).' }
if (-not (Test-Path scopes.local.json)) { Write-Warning 'scopes.local.json is missing: copy scopes.example.json and set your SharePoint URLs.' }
npm start
