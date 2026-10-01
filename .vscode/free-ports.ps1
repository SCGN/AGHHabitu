param(
    [int[]]$Ports = @(3000, 3003, 4203, 8324)
)

foreach ($port in $Ports) {
    $connections = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if (-not $connections) {
        Write-Host "Puerto $port libre."
        continue
    }
    $processIds = $connections | Select-Object -ExpandProperty OwningProcess -Unique
    foreach ($processId in $processIds) {
        try {
            $proc = Get-Process -Id $processId -ErrorAction Stop
            Write-Host "Matando proceso '$($proc.ProcessName)' (PID $processId) que ocupa el puerto $port..."
            Stop-Process -Id $processId -Force -ErrorAction Stop
        } catch {
            Write-Host "No se pudo terminar el proceso PID $processId en el puerto $port : $($_.Exception.Message)"
        }
    }
}
