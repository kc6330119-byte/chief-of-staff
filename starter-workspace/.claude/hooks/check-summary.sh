# Chief of Staff for Managers: checks a meeting summary after Claude saves it. .claude/settings.json runs this after
# each Edit or Write, with Claude Code's JSON about the save on stdin. It only reads: it writes, changes and deletes
# nothing. A save outside meeting-notes/, playbook/ and shared/ is passed over without starting the app. The app used
# is the first copy, in /Applications then ~/Applications, that is 0.4.0 or later; an older one, which has no --hook,
# is never started. The app checks the summary, and its exit code and what it prints are this script's: 2, with what
# it could not read on stderr for Claude to fix, or 0, with a line for Claude on stdout when nothing could not be read
# (0.4.3 or later). With no app to check it, the script tells Claude so without blocking: exit 0, and on stdout the
# JSON that gives Claude Code a line for Claude.
#
# A save under playbook/, the team playbook, goes to the app too (0.5.0 or later): it runs the playbook's export check
# and answers the same way, 2 with what it found in the saved file, or 0 with a line that says the file is ready to
# export. An app older than 0.5.0 says nothing about such a save.
#
# A save under shared/, the shared notes, goes to the app as well (0.6.0 or later): it runs the shared notes' check and
# answers the same way, 2 with what it found in the saved note, or 0 with a line that says the note is ready to share.
# An app older than 0.6.0 says nothing about such a save.

payload=$(cat)
case $payload in
  */meeting-notes/* | */playbook/* | */shared/*) ;;
  *) exit 0 ;;
esac

# The line, as a JSON string (a backslash or a double quote escaped), in the PostToolUse output Claude reads; then exit 0.
tell() {
  line=$(printf '%s' "$1" | sed 's/[\\"]/\\&/g')
  printf '{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"%s"}}\n' "$line"
  exit 0
}

found=
for app in "/Applications/Chief of Staff for Managers.app" "$HOME/Applications/Chief of Staff for Managers.app"; do
  [ -x "$app/Contents/MacOS/chief-of-staff" ] || continue
  found=yes
  # 0.4.0 or later: a major version above 0, or 0 and a minor version of 4 or more. A version that isn't numbers and
  # dots, starting with a number, is one that can't be read.
  version=$(/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$app/Contents/Info.plist" 2>/dev/null)
  case $version in
    '' | .* | *[!0-9.]*) continue ;;
  esac
  major=${version%%.*}
  minor=${version#"$major"}
  minor=${minor#.}
  minor=${minor%%.*}
  [ "$major" -eq 0 ] && [ "${minor:-0}" -lt 4 ] && continue
  printf '%s\n' "$payload" | "$app/Contents/MacOS/chief-of-staff" --hook
  exit
done

[ -n "$found" ] && tell "This version of Chief of Staff for Managers can't check summaries; update to 0.4.0 or later."
tell "Chief of Staff for Managers isn't installed, so this summary wasn't checked."
