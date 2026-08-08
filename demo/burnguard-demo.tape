# Regenerate with:
#   vhs demo/burnguard-demo.tape
# (run from the repo root; requires vhs on PATH, https://github.com/charmbracelet/vhs)
# Fixture payloads live in demo/fixtures/ so this tape never has to embed
# escaped JSON in a Type string (VHS's tape parser chokes on that).

Output demo/burnguard-demo.gif

Set Shell "bash"
Set FontSize 20
Set Width 1120
Set Height 680
Set Padding 24
Set Theme "Dracula"
Set TypingSpeed 35ms

Hide
Type "export CLAUDE_PLUGIN_DATA=$(mktemp -d) && clear" Enter
Show

Type "burnguard status" Enter
Sleep 1s

Type "# a session spawns 3 subagents..." Enter
Sleep 500ms
Hide
Type "for i in 1 2 3; do node scripts/track-subagent-start.js < demo/fixtures/spawn-event.json; done" Enter
Show

Type "burnguard status" Enter
Sleep 1500ms

Type "# next spawn attempt: nudge zone" Enter
Sleep 500ms
Type "node scripts/guard-agent-spawn.js < demo/fixtures/pretool-event.json | jq ." Enter
Sleep 2s

Type "# ...two more spawns happen anyway" Enter
Sleep 500ms
Hide
Type "for i in 4 5; do node scripts/track-subagent-start.js < demo/fixtures/spawn-event.json; done" Enter
Show

Type "# next spawn attempt: block threshold hit" Enter
Sleep 500ms
Type "node scripts/guard-agent-spawn.js < demo/fixtures/pretool-event.json | jq ." Enter
Sleep 2500ms

Type "burnguard allow-once sess-7f3a21" Enter
Sleep 1500ms

Type "burnguard reset sess-7f3a21" Enter
Sleep 1s

Type "burnguard status" Enter
Sleep 2s
