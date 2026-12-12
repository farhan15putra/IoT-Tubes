$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$runtime = Join-Path $PSScriptRoot 'runtime'
if (Test-Path $runtime) { throw 'broker/runtime already exists. Existing credentials left unchanged.' }
$passwd = (Get-Command mosquitto_passwd.exe -ErrorAction Stop).Source
New-Item -ItemType Directory -Path $runtime | Out-Null

function New-Password {
    $bytes = New-Object byte[] 24
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    return [Convert]::ToBase64String($bytes)
}

$device = New-Password
$ml = New-Password
$dashboard = New-Password
$passwordFile = Join-Path $runtime 'passwords'
# mosquitto_passwd -U hashes this temporary plaintext file in place.
@("mbg-device:$device", "mbg-ml:$ml", "mbg-dashboard:$dashboard") | Set-Content $passwordFile -Encoding Ascii
& $passwd -U $passwordFile
if ($LASTEXITCODE -ne 0) { throw 'Failed to hash broker passwords.' }
@("MQTT_HOST=127.0.0.1", 'MQTT_PORT=1884', "MQTT_USERNAME=mbg-ml", "MQTT_PASSWORD=$ml") | Set-Content (Join-Path $runtime 'ml.env') -Encoding Ascii
@("MQTT_HOST=127.0.0.1", 'MQTT_PORT=1884', "MQTT_USERNAME=mbg-device", "MQTT_PASSWORD=$device") | Set-Content (Join-Path $runtime 'device.env') -Encoding Ascii
$dashboardEnv = Join-Path $root 'dashboard/.env.local'
if (!(Test-Path $dashboardEnv)) {
    @('VITE_MQTT_URL=ws://127.0.0.1:9001', 'VITE_MQTT_USERNAME=mbg-dashboard', "VITE_MQTT_PASSWORD=$dashboard") | Set-Content $dashboardEnv -Encoding Ascii
} else { Write-Warning 'dashboard/.env.local exists; merge credentials from broker/runtime manually.' }
@('VITE_MQTT_URL=ws://127.0.0.1:9001', 'VITE_MQTT_USERNAME=mbg-dashboard', "VITE_MQTT_PASSWORD=$dashboard") | Set-Content (Join-Path $runtime 'dashboard.env') -Encoding Ascii
$firmwareConfig = Join-Path $root 'firmware/config.h'
if (!(Test-Path $firmwareConfig)) {
    $config = Get-Content (Join-Path $root 'firmware/config.example.h') -Raw
    $config.Replace('DEVICE_MQTT_PASSWORD', $device) | Set-Content $firmwareConfig -Encoding Ascii
}
Write-Output 'Credentials created in ignored broker/runtime, dashboard/.env.local and firmware/config.h. Do not commit or share these files.'
