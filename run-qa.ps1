# ==============================================================================
# run-qa.ps1 â€” Ejecutor de QA del proyecto. Autodetecta el stack.
# Uso: .\run-qa.ps1 [-SkipLint] [-SkipTests] [-Filter <patron>]
# Exit code: 0 = todo verde, 1 = algo ha fallado.
# ==============================================================================
[CmdletBinding()]
param(
    [string]$TargetDir = $(if ($PSScriptRoot) { $PSScriptRoot } else { $PWD.Path }),
    [switch]$SkipLint,
    [switch]$SkipTests,
    [string]$Filter
)

$ErrorActionPreference = 'Continue'
$results = [System.Collections.Generic.List[object]]::new()

function Invoke-Step {
    param([string]$Name, [scriptblock]$Action)
    Write-Host "--- $Name ---" -ForegroundColor Yellow
    $ok = $true
    try { & $Action; if ($LASTEXITCODE -ne 0 -and $null -ne $LASTEXITCODE) { $ok = $false } }
    catch { $ok = $false; Write-Host $_.Exception.Message -ForegroundColor Red }
    $script:results.Add([pscustomobject]@{ Paso = $Name; Estado = $(if ($ok) { 'PASS' } else { 'FAIL' }) })
    return $ok
}

function Test-File { param([string]$Pattern) [bool](Get-ChildItem -LiteralPath $TargetDir -Filter $Pattern -File -ErrorAction SilentlyContinue) }

Push-Location $TargetDir
try {
    $isDotnet = (Test-File '*.sln') -or (Get-ChildItem -Path $TargetDir -Filter '*.csproj' -Recurse -Depth 3 -ErrorAction SilentlyContinue)
    $isNode   = Test-Path (Join-Path $TargetDir 'package.json')
    $isPython = (Test-Path (Join-Path $TargetDir 'pyproject.toml')) -or (Test-Path (Join-Path $TargetDir 'requirements.txt'))
    $isFlutter= Test-Path (Join-Path $TargetDir 'pubspec.yaml')
    $isGo     = Test-Path (Join-Path $TargetDir 'go.mod')

    if (-not ($isDotnet -or $isNode -or $isPython -or $isFlutter -or $isGo)) {
        Write-Host 'No se ha detectado ningun stack conocido. Edita run-qa.ps1 con los comandos del proyecto.' -ForegroundColor Yellow
        exit 1
    }

    if ($isDotnet) {
        Invoke-Step 'Build (dotnet)' { dotnet build --nologo -v minimal } | Out-Null
        if (-not $SkipTests) { Invoke-Step 'Tests (dotnet)' { if ($Filter) { dotnet test --nologo -v minimal --filter $Filter } else { dotnet test --nologo -v minimal } } | Out-Null }
    }
    if ($isNode) {
        $pkg = Get-Content (Join-Path $TargetDir 'package.json') -Raw | ConvertFrom-Json
        $scripts = if ($pkg.PSObject.Properties.Name -contains 'scripts') { $pkg.scripts.PSObject.Properties.Name } else { @() }
        if ($scripts -contains 'build') { Invoke-Step 'Build (npm)' { npm run build } | Out-Null }
        if (-not $SkipLint -and $scripts -contains 'lint') { Invoke-Step 'Lint (npm)' { npm run lint } | Out-Null }
        if (-not $SkipTests -and $scripts -contains 'test') { Invoke-Step 'Tests (npm)' { npm test } | Out-Null }
    }
    if ($isPython) {
        if (-not $SkipLint) { Invoke-Step 'Lint (ruff)' { ruff check . } | Out-Null }
        if (-not $SkipTests) { Invoke-Step 'Tests (pytest)' { if ($Filter) { pytest -q -k $Filter } else { pytest -q } } | Out-Null }
    }
    if ($isFlutter) {
        if (-not $SkipLint) { Invoke-Step 'Lint (flutter analyze)' { flutter analyze } | Out-Null }
        if (-not $SkipTests) { Invoke-Step 'Tests (flutter)' { flutter test } | Out-Null }
    }
    if ($isGo) {
        Invoke-Step 'Build (go)' { go build ./... } | Out-Null
        if (-not $SkipTests) { Invoke-Step 'Tests (go)' { go test ./... } | Out-Null }
    }
}
finally { Pop-Location }

Write-Host ""
$results | Format-Table -AutoSize
$failed = @($results | Where-Object Estado -eq 'FAIL').Count
if ($failed -gt 0) { Write-Host "QA: FALLO ($failed pasos en rojo)" -ForegroundColor Red; exit 1 }
Write-Host 'QA: EXITO' -ForegroundColor Green
exit 0
