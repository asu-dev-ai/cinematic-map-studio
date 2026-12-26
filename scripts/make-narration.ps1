param(
  [string]$Project = "projects/example-saudi.json",
  [string]$OutDir = "output/audio"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$projectPath = Join-Path $root $Project
if (!(Test-Path $projectPath)) { throw "Project not found: $projectPath" }

New-Item -ItemType Directory -Force -Path (Join-Path $root $OutDir) | Out-Null
$proj = Get-Content $projectPath -Raw | ConvertFrom-Json

Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.Rate = -1
$synth.Volume = 100

$i = 0
foreach ($scene in $proj.scenes) {
  $i++
  $text = [string]$scene.voiceoverCue
  if ([string]::IsNullOrWhiteSpace($text)) { $text = [string]$scene.name }
  $safe = "{0:D2}-{1}" -f $i, ($scene.id -replace '[^a-zA-Z0-9_-]','')
  $out = Join-Path $root "$OutDir/$safe.wav"
  $synth.SetOutputToWaveFile($out)
  $synth.Speak($text)
  Write-Host "WROTE $out"
}
$synth.Dispose()
Write-Host "Done. Generated $i narration clips (Windows TTS, no API key)."