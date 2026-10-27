# scripts/dev-clean.ps1
# Nettoie les processus Node zombies occupant les ports de développement Aumatly.
$ErrorActionPreference = 'SilentlyContinue'

$ports = 3000, 3001, 7233

foreach ($port in $ports) {
    $lines = netstat -ano | Select-String -Pattern (":$port\s")
    $pids = @()
    foreach ($line in $lines) {
        $parts = ($line.ToString() -split '\s+') | Where-Object { $_ -ne '' }
        if ($parts.Length -ge 5) {
            $pid = $parts[-1]
            if ($pid -match '^\d+$' -and $pid -ne '0') {
                $pids += [int]$pid
            }
        }
    }
    $pids = $pids | Sort-Object -Unique
    foreach ($processId in $pids) {
        try {
            $proc = Get-Process -Id $processId -ErrorAction Stop
            if ($proc) {
                Stop-Process -Id $processId -Force -ErrorAction Stop
                Write-Host "Port $port : processus $processId ($($proc.ProcessName)) arrêté."
            }
        } catch {
            # Processus déjà disparu ou protégé : on ignore.
        }
    }
}

# Libère également les workers Node orphelins éventuels liés à ce projet.
Get-Process node -ErrorAction SilentlyContinue | Where-Object {
    try { $_.Path -and $_.Path -like '*saas-mariage*' } catch { $false }
} | ForEach-Object {
    try { Stop-Process -Id $_.Id -Force -ErrorAction Stop } catch {}
}

Write-Host 'Nettoyage des ports de développement terminé.'
