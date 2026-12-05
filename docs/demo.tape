# Record a terminal demo with vhs (https://github.com/charmbracelet/vhs):
#   vhs docs/demo.tape
Output docs/demo.gif
Set FontSize 16
Set Width 1300
Set Height 900
Set Theme "Catppuccin Mocha"
Set TypingSpeed 40ms

Type "npx spec-drift demo"
Enter
Sleep 4s
Type "npx spec-drift demo --fail-under 90; echo exit $?"
Enter
Sleep 4s
Type "npx spec-drift reqs examples/team-invites/docs/specs/team-invites.md"
Enter
Sleep 3s
