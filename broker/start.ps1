$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
if (!(Test-Path 'broker/runtime/passwords')) { throw 'Run broker/setup.ps1 first.' }
& mosquitto.exe -c broker/mosquitto.conf -v
if ($LASTEXITCODE -ne 0) { throw "Mosquitto exited: $LASTEXITCODE" }
