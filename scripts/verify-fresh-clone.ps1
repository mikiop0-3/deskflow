param(
  [Parameter(Mandatory=$true)][string]$Destination,
  [ValidatePattern('^deskflow-verify-[a-z0-9-]+$')][string]$ProjectName = ('deskflow-verify-' + (Get-Date -Format 'yyyyMMddHHmmss')),
  [ValidateRange(1024,65535)][int]$FrontendPort = 3100,
  [ValidateRange(1024,65535)][int]$BackendPort = 4100,
  [ValidateRange(1024,65535)][int]$MailpitPort = 8125,
  [switch]$ColdBuild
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
if ($LASTEXITCODE -ne 0) { throw 'Docker is unavailable.' }
if (@(docker volume ls -q --filter "label=com.docker.compose.project=$ProjectName").Count -gt 0) { throw 'Verification volumes already exist.' }
if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect Docker volumes.' }
foreach ($key in 'POSTGRES_PASSWORD','JWT_SECRET','SEED_ADMIN_PASSWORD','SEED_AGENT_PASSWORD','SEED_EMPLOYEE_PASSWORD','COMPOSE_PROJECT_NAME','COMPOSE_FILE') {
  if ([Environment]::GetEnvironmentVariable($key)) { throw "Unset $key in this shell before testing the blank template." }
}
$timer = [Diagnostics.Stopwatch]::StartNew()
git clone --no-local $repository $destinationPath
if ($LASTEXITCODE -ne 0) { throw 'Clone failed.' }
Push-Location $destinationPath
try {
  $revision = (git rev-parse HEAD).Trim()
  Copy-Item -LiteralPath .env.example -Destination .env
  $templateHash = (Get-FileHash -LiteralPath .env.example).Hash
  # Force dependency downloads without pruning the developer's local Docker cache.
  $buildSettings = ''
  if ($ColdBuild) {
    $namespace = [Guid]::NewGuid().ToString('N')
    $buildSettings = "build: { no_cache: true, args: { BUILDKIT_CACHE_MOUNT_NS: deskflow-$namespace } }"
  }
  @"
name: $ProjectName
services:
  frontend:
    image: deskflow-frontend:$ProjectName
    $buildSettings
    environment:
      APP_ORIGIN: http://localhost:$FrontendPort
    ports: !override
      - "127.0.0.1:${FrontendPort}:3000"
  backend:
    image: deskflow-backend:$ProjectName
    $buildSettings
    environment:
      FRONTEND_URL: http://localhost:$FrontendPort
    ports: !override
      - "127.0.0.1:${BackendPort}:4000"
  worker:
    image: deskflow-backend:$ProjectName
  postgres:
    image: deskflow-postgres:$ProjectName
    $buildSettings
  migrate:
    image: deskflow-db-tools:$ProjectName
    $buildSettings
  minio:
    image: deskflow-minio:$ProjectName
    $buildSettings
  mailpit:
    ports: !override
      - "127.0.0.1:${MailpitPort}:8025"
"@ | Set-Content docker-compose.override.yml -Encoding utf8
  $compose = @('-p',$ProjectName)
  $config = docker compose @compose config --format json | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0 -or $config.name -ne $ProjectName) { throw 'Isolated Compose configuration invalid.' }
  if ($ColdBuild -and @(docker image ls -q --filter "reference=*:$ProjectName").Count -gt 0) {
    throw 'Choose a new project name for a cold build. An image with this tag already exists.'
  }
  foreach ($volume in $config.volumes.PSObject.Properties.Value) {
    if (!$volume.name.StartsWith($ProjectName + '_')) { throw 'Unexpected volume name.' }
  }
  if ($config.services.postgres.environment.POSTGRES_PASSWORD -or $config.services.backend.environment.JWT_SECRET) {
    throw 'Expected blank database and signing credentials.'
  }
  foreach ($role in 'ADMIN','AGENT','EMPLOYEE') {
    if ($config.services.migrate.environment."SEED_${role}_PASSWORD") { throw 'Expected blank seed passwords.' }
  }
  docker compose @compose up --detach --wait --wait-timeout 600 *> fresh-clone-startup.log
  if ($LASTEXITCODE -ne 0) { Get-Content fresh-clone-startup.log -Tail 50; throw 'Fresh startup failed; inspect isolated logs.' }
  $services = @(docker compose @compose ps --format json | ForEach-Object { $_ | ConvertFrom-Json })
  if ($services.Count -ne 7 -or @($services | Where-Object { $_.Health -ne 'healthy' -or $_.State -ne 'running' }).Count) { throw 'Expected seven healthy services including MinIO.' }
  $frontendHealth = Invoke-RestMethod "http://localhost:$FrontendPort/health"
  $backendHealth = Invoke-RestMethod "http://localhost:$BackendPort/health"
  if ($backendHealth.database -ne 'up') { throw 'Database health check failed.' }
  # Exercise the seeded accounts without writing passwords or tokens to the host.
  Get-Content -LiteralPath scripts/verify-logins.cjs -Raw | docker compose @compose run --rm --no-deps -T migrate node
  if ($LASTEXITCODE -ne 0) { throw 'Seed account login check failed.' }
  $timer.Stop()
  if ((Get-FileHash -LiteralPath .env).Hash -ne $templateHash) { throw 'Startup changed the environment file.' }
  $result = [ordered]@{
    revision=$revision;project=$ProjectName;elapsedSeconds=[math]::Round($timer.Elapsed.TotalSeconds,2)
    withinTenMinutes=($timer.Elapsed.TotalMinutes -le 10)
    environment='Local Git clone on the same Docker host. Base images may be cached. Fresh project volumes and credentials.'
    coldBuild=$ColdBuild.IsPresent
    frontendPort=$FrontendPort;backendPort=$BackendPort;mailpitPort=$MailpitPort
    services=@($services | Select-Object Service,State,Health)
    templateUnchanged=$true
    verifiedRoles=@('EMPLOYEE','AGENT','ADMIN')
    frontendHealth=$frontendHealth
    backendHealth=$backendHealth
  }
  $result | ConvertTo-Json -Depth 6 | Set-Content fresh-clone-evidence.json -Encoding utf8
  $result | ConvertTo-Json -Depth 6
  if (!$result.withinTenMinutes) { throw 'Clone and startup took longer than ten minutes.' }
  # Deliberately leave the isolated stack available for workflow/outage checks.
  # Cleanup later with `docker compose down`
  # from this clone. Never use the development project for destructive-volume tests.
} finally { Pop-Location }
