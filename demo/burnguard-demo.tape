# Regenerate with:
#   vhs demo/burnguard-demo.tape
# (run from the repo root; requires vhs on PATH, https://github.com/charmbracelet/vhs)
# Fixture payloads live in demo/fixtures/ so this tape never has to embed
# escaped JSON in a Type string (VHS's tape parser chokes on that).
#
# Uses PowerShell, not bash: VHS's `Set Shell` only accepts a fixed keyword
# (no arbitrary path), and on a Windows machine with WSL installed, its
# "bash" keyword resolves to the broken WSL launcher at
# C:\Windows\System32\bash.exe -- confirmed the hard way, an earlier
# recording silently captured nothing but that launcher's WSL error dump
# for its entire duration. PowerShell sidesteps the ambiguity entirely.

Output demo/burnguard-demo.gif

Set Shell "powershell"
Set FontSize 20
Set Width 1120
Set Height 680
Set Padding 24
Set Theme "Dracula"
Set TypingSpeed 35ms

Hide
Type "$env:CLAUDE_PLUGIN_DATA = Join-Path $env:TEMP ('burnguard-demo-' + [guid]::NewGuid()); New-Item -ItemType Directory -Path $env:CLAUDE_PLUGIN_DATA | Out-Null; Clear-Host" Enter
Show

Type "burnguard status" Enter
Sleep 1s

Type "# a session spawns 3 subagents..." Enter
Sleep 500ms
Hide
Type "1..3 | ForEach-Object { Get-Content demo/fixtures/spawn-event.json | node scripts/track-subagent-start.js }" Enter
Show

Type "burnguard status" Enter
Sleep 1500ms

Type "# next spawn attempt: nudge zone" Enter
Sleep 500ms
Type "Get-Content demo/fixtures/pretool-event.json | node scripts/guard-agent-spawn.js | jq ." Enter
Sleep 2s

Type "# ...two more spawns happen anyway" Enter
Sleep 500ms
Hide
Type "4..5 | ForEach-Object { Get-Content demo/fixtures/spawn-event.json | node scripts/track-subagent-start.js }" Enter
Show

Type "# next spawn attempt: block threshold hit" Enter
Sleep 500ms
Type "Get-Content demo/fixtures/pretool-event.json | node scripts/guard-agent-spawn.js | jq ." Enter
Sleep 2500ms

Type "burnguard allow-once sess-7f3a21" Enter
Sleep 1500ms

Type "burnguard reset sess-7f3a21" Enter
Sleep 1s

Type "burnguard status" Enter
Sleep 2s
