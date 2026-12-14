# ==============================================================================
# CFAO Comptes rendus - deploiement (images Docker Hub) avec detection d'hote LAN (Windows)
#   .\deploy.ps1 [-ComposeFile docker-compose.prod.yml] [-EnvFile .env]
# Les valeurs du .env priment ; a defaut, le module est servi en HTTP sur le LAN.
# ==============================================================================
param (
    [string]$ComposeFile = "docker-compose.prod.yml",
    [string]$EnvFile = ".env"
)

if (-not (Test-Path $EnvFile)) { New-Item -ItemType File $EnvFile | Out-Null }
# Secrets : lisible par le seul compte qui deploie (heritage des droits coupe).
icacls $EnvFile /inheritance:r /grant:r "$($env:USERNAME):(R,W)" | Out-Null

function Get-EnvValue([string]$key) {
    $match = (Get-Content $EnvFile | Where-Object { $_ -match "^$key=(.*)$" } | Select-Object -Last 1)
    if ($match -match "^$key=(.*)$") { return $matches[1].Trim() }
    return $null
}

function Resolve-Value([string]$key, [string]$fallback) {
    $v = [Environment]::GetEnvironmentVariable($key)
    if (-not $v) { $v = Get-EnvValue $key }
    if (-not $v) { $v = $fallback }
    Set-Item "env:$key" $v
    return $v
}

# 1. Secrets : generes une seule fois puis conserves dans le .env (la base
#    est initialisee avec ce mot de passe, il ne doit plus changer).
foreach ($cle in "SECRET_KEY", "POSTGRES_PASSWORD") {
    if (-not (Get-EnvValue $cle)) {
        $octets = New-Object byte[] 48
        [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($octets)
        $valeur = ([Convert]::ToBase64String($octets) -replace '[/+=]', '').Substring(0, 50)
        Add-Content -Path $EnvFile -Value "$cle=$valeur" -Encoding ascii
        Write-Host "[deploy] $cle genere dans $EnvFile" -ForegroundColor Cyan
    }
}

# 2. Hote LAN
$lan = $env:CR_LAN_HOST
if (-not $lan) { $lan = Get-EnvValue "CR_LAN_HOST" }
if (-not $lan) {
    try {
        $lan = (Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias 'Wi-Fi*','Ethernet*' |
                Where-Object { $_.IPAddress -notmatch '^127\.' -and $_.IPAddress -notmatch '^169\.254\.' } |
                Select-Object -First 1).IPAddress
    } catch { }
    if (-not $lan) { $lan = "localhost" }
}

# 3. Port, liaison et URL publique : .env > valeurs LAN
$port = Resolve-Value "CR_PORT" "8090"
Resolve-Value "CR_BIND" "0.0.0.0" | Out-Null
$url = Resolve-Value "CR_PUBLIC_URL" "http://$($lan):$port"
$hote = ($url -replace '^[a-z]+://', '') -replace '[:/].*$', ''
$origines = Resolve-Value "ORIGINES_AUTORISEES" "$url,http://localhost:$port"
Resolve-Value "ALLOWED_HOSTS" "$hote,localhost,127.0.0.1" | Out-Null
$secure = Resolve-Value "COOKIE_SECURE" $(if ($url -like 'https://*') { "True" } else { "False" })

Write-Host "==========================================================" -ForegroundColor Green
Write-Host " CFAO Comptes rendus - Deploiement Conteneurs (Windows)" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Green
Write-Host " Fichier Compose  : $ComposeFile"
Write-Host " Fichier d'env    : $EnvFile"
Write-Host " Hote LAN         : $lan" -ForegroundColor Yellow
Write-Host " URL publique     : $url" -ForegroundColor Cyan
Write-Host " Origines         : $origines"
Write-Host " Cookie Secure    : $secure"
Write-Host "==========================================================" -ForegroundColor Green

docker compose --env-file $EnvFile -f $ComposeFile pull
# --remove-orphans : retire l'ancien conteneur `api` (service renomme cr-api) ; volumes gardes.
docker compose --env-file $EnvFile -f $ComposeFile up -d --remove-orphans

if (Get-EnvValue "CR_COMPTE_TECHNIQUE_MDP") {
    Write-Host "[deploy] Une fois connecte au compte technique, retirer CR_COMPTE_TECHNIQUE_MDP de $EnvFile :" -ForegroundColor Yellow
    Write-Host "         le mot de passe initial n'y sert plus et ne doit pas rester sur le disque." -ForegroundColor Yellow
}
