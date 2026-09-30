# ==============================================================================
# run-qa.ps1 — Ejecutor de QA del proyecto. Autodetecta el stack.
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
    $isDotnet     = (Test-File '*.sln') -or (Get-ChildItem -Path $TargetDir -Filter '*.csproj' -Recurse -Depth 3 -ErrorAction SilentlyContinue)
    $isNode       = Test-Path (Join-Path $TargetDir 'package.json')
    $isPython     = (Test-Path (Join-Path $TargetDir 'pyproject.toml')) -or (Test-Path (Join-Path $TargetDir 'requirements.txt')) -or (Get-ChildItem -Path $TargetDir -Filter '*.py' -File -ErrorAction SilentlyContinue)
    $isFlutter    = Test-Path (Join-Path $TargetDir 'pubspec.yaml')
    $isGo         = Test-Path (Join-Path $TargetDir 'go.mod')
    $isPowerShell = [bool](Get-ChildItem -Path $TargetDir -Filter '*.ps1' -File -Recurse -Depth 2 -ErrorAction SilentlyContinue)

    if (-not ($isDotnet -or $isNode -or $isPython -or $isFlutter -or $isGo -or $isPowerShell)) {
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
        $hasRuff = [bool](Get-Command ruff -ErrorAction SilentlyContinue)
        $hasPytest = [bool](Get-Command pytest -ErrorAction SilentlyContinue)
        if (-not $SkipLint) {
            if ($hasRuff) { Invoke-Step 'Lint (ruff)' { ruff check . } | Out-Null }
            else {
                Invoke-Step 'Sintaxis (python compile)' {
                    $pyFiles = Get-ChildItem -Path $TargetDir -Filter '*.py' -Recurse -Depth 3 -File -ErrorAction SilentlyContinue
                    foreach ($py in $pyFiles) { python -m py_compile $py.FullName }
                } | Out-Null
            }
        }
        if (-not $SkipTests -and $hasPytest) {
            Invoke-Step 'Tests (pytest)' { if ($Filter) { pytest -q -k $Filter } else { pytest -q } } | Out-Null
        }
    }
    if ($isFlutter) {
        if (-not $SkipLint) { Invoke-Step 'Lint (flutter analyze)' { flutter analyze } | Out-Null }
        if (-not $SkipTests) { Invoke-Step 'Tests (flutter)' { flutter test } | Out-Null }
    }
    if ($isGo) {
        Invoke-Step 'Build (go)' { go build ./... } | Out-Null
        if (-not $SkipTests) { Invoke-Step 'Tests (go)' { go test ./... } | Out-Null }
    }
    if ($isPowerShell) {
        if (-not $SkipLint) {
            Invoke-Step 'Sintaxis (PowerShell)' {
                $psFiles = Get-ChildItem -Path $TargetDir -Filter '*.ps1' -Recurse -Depth 3 -File -ErrorAction SilentlyContinue
                $errCount = 0
                foreach ($f in $psFiles) {
                    $err = $null
                    [void][System.Management.Automation.Language.Parser]::ParseFile($f.FullName, [ref]$null, [ref]$err)
                    if ($err) { $errCount++; Write-Host "Error sintaxis en $($f.Name): $err" -ForegroundColor Red }
                }
                if ($errCount -gt 0) { throw "$errCount archivos PowerShell con errores de sintaxis." }
            } | Out-Null
        }
    }
}
finally { Pop-Location }

Write-Host ""
$results | Format-Table -AutoSize
$failed = @($results | Where-Object Estado -eq 'FAIL').Count
if ($failed -gt 0) { Write-Host "QA: FALLO ($failed pasos en rojo)" -ForegroundColor Red; exit 1 }
Write-Host 'QA: EXITO' -ForegroundColor Green
exit 0
