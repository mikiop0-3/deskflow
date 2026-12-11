param(
  [Parameter(Mandatory=$true)][string]$Destination,
  [ValidatePattern('^deskflow-verify-[a-z0-9-]+$')][string]$ProjectName = ('deskflow-verify-' + (Get-Date -Format 'yyyyMMddHHmmss')),
  [ValidateRange(1024,65535)][int]$FrontendPort = 3100,
  [ValidateRange(1024,65535)][int]$BackendPort = 4100,
  [ValidateRange(1024,65535)][int]$MailpitPort = 8125
)
$ErrorActionPreference = 'Stop'
$repository = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$destinationPath = [IO.Path]::GetFullPath($Destination)
if (Test-Path -LiteralPath $destinationPath) { throw 'Destination must not exist; this test never overwrites a checkout.' }
if (@($FrontendPort,$BackendPort,$MailpitPort | Select-Object -Unique).Count -ne 3) { throw 'Choose three distinct ports.' }
foreach ($port in @($FrontendPort,$BackendPort,$MailpitPort)) {
  $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$port)
  try { $probe.Start() } finally { $probe.Stop() }
}
if (@(docker ps -aq --filter "label=com.docker.compose.project=$ProjectName").Count -gt 0) { throw 'Verification project already exists.' }
if (@(docker volume ls -q --filter "label=com.docker.compose.project=$ProjectName").Count -gt 0) { throw 'Verification volumes already exist.' }
$timer = [Diagnostics.Stopwatch]::StartNew()
git clone --no-local $repository $destinationPath
if ($LASTEXITCODE -ne 0) { throw 'Clone failed.' }
Push-Location $destinationPath
try {
  $revision = (git rev-parse HEAD).Trim()
  $environment = Get-Content .env.example -Raw
  $settings = @{
    COMPOSE_PROJECT_NAME=$ProjectName
    DESKFLOW_VERSION=$ProjectName
    FRONTEND_URL="http://localhost:$FrontendPort"
    MAILPIT_UI_PORT="$MailpitPort"
  }
  foreach ($key in @('POSTGRES_PASSWORD','JWT_SECRET','SEED_ADMIN_PASSWORD','SEED_AGENT_PASSWORD','SEED_EMPLOYEE_PASSWORD')) {
    $settings[$key]=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
  }
  foreach ($key in $settings.Keys) {
    $environment = [regex]::Replace($environment,"(?m)^$key=.*$","$key=$($settings[$key])")
  }
  [IO.File]::WriteAllText((Join-Path $destinationPath '.env'),$environment,[Text.UTF8Encoding]::new($false))
  # The only override is host ports, to avoid the existing development services.
  @"
services:
  frontend:
    ports: !override
      - "127.0.0.1:${FrontendPort}:3000"
  backend:
    ports: !override
      - "127.0.0.1:${BackendPort}:4000"
"@ | Set-Content compose.verify.yml -Encoding utf8
  $compose = @('-f','docker-compose.yml','-f','compose.verify.yml')
  docker compose @compose config --quiet
  if ($LASTEXITCODE -ne 0) { throw 'Isolated Compose configuration invalid.' }
  docker compose @compose up --build --detach --wait --wait-timeout 600 *> fresh-clone-startup.log
  if ($LASTEXITCODE -ne 0) { Get-Content fresh-clone-startup.log -Tail 50; throw 'Fresh startup failed; inspect isolated logs.' }
  $timer.Stop()
  $services = @(docker compose @compose ps --format json | ForEach-Object { $_ | ConvertFrom-Json })
  if ($services.Count -ne 6 -or @($services | Where-Object { $_.Health -ne 'healthy' -or $_.State -ne 'running' }).Count) { throw 'Expected six healthy services.' }
  $result = [ordered]@{
    revision=$revision;project=$ProjectName;elapsedSeconds=[math]::Round($timer.Elapsed.TotalSeconds,2)
    withinTenMinutes=($timer.Elapsed.TotalMinutes -le 10)
    environment='Separate local Git clone on the same Docker host; existing Docker cache available, new project volumes and credentials.'
    frontendPort=$FrontendPort;backendPort=$BackendPort;mailpitPort=$MailpitPort
    services=@($services | Select-Object Service,State,Health)
    frontendHealth=(Invoke-RestMethod "http://localhost:$FrontendPort/health")
    backendHealth=(Invoke-RestMethod "http://localhost:$BackendPort/health")
  }
  $result | ConvertTo-Json -Depth 6 | Set-Content fresh-clone-evidence.json -Encoding utf8
  $result | ConvertTo-Json -Depth 6
  # Deliberately leave the isolated stack available for workflow/outage checks.
  # Cleanup later with `docker compose -f docker-compose.yml -f compose.verify.yml down`
  # from this clone. Never use the development project for destructive-volume tests.
} finally { Pop-Location }
