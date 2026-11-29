#!/bin/sh
# Purpose: Stop a command that destroys work before it runs.
# Blocks: `rm -rf` on `/` or a home folder, `git push --force`, `git reset --hard`, and `DROP DATABASE` or `DROP TABLE`.
# Tool: Bash
# Last reviewed: 2026-10-18
#
# It runs before each Bash command, with the command as JSON on stdin. Exit 2 stops the command and gives
# the line on stderr to the assistant. Exit 0 lets the command run. The script reads stdin and nothing
# else, and it writes, changes and deletes nothing.
#
# What it blocks, each in the ways it is usually written:
#   - rm with both a recursive and a force option (-rf, -fr, -r -f, --recursive --force), aimed at the
#     top of the disk or at a home folder: ~, $HOME, or a folder directly inside Users or home at the
#     top of the disk. A folder further down, such as a project's build folder, is let through.
#   - git push with --force or -f. --force-with-lease is let through.
#   - git reset with --hard.
#   - DROP DATABASE or DROP TABLE, in any capitals.
#
# It matches the command's text. It does not follow a variable, an alias or a script, so it stops a slip
# and not someone set on getting past it. A command that only mentions one of these, in a commit message
# or a search, is blocked too.

LC_ALL=C
export LC_ALL

payload=$(cat)

# The command: the text of "command" in the JSON.
command=$(printf '%s' "$payload" | tr '\n\r\t' '   ' |
  sed -n -E 's/^.*"command"[[:space:]]*:[[:space:]]*"(([^"\\]|\\.)*)".*$/\1/p')
[ -n "$command" ] || exit 0

# JSON's escapes undone. A line break becomes ";", so each line is looked at as a command of its own, and
# a line that ends in a backslash is joined to the next. $soh stands in for a backslash meanwhile.
soh=$(printf '\001')
command=$(printf '%s' "$command" |
  sed -e 's/\\\\/'"$soh"'/g' -e 's/'"$soh"'\\n/ /g' -e 's/\\[nr]/;/g' -e 's/\\t/ /g' \
    -e 's/\\"/"/g' -e 's|\\/|/|g' -e 's/'"$soh"'/\\/g')

# One command to a line, without its quotes: the text is cut at each ; | & ( ) and backquote.
lines=$(printf '%s\n' "$command" | tr -d "\"'" | tr ';|&()`' '\n\n\n\n\n\n')

blocked() {
  printf '%s\n' "Blocked by the team playbook: this command has $1, which block-destructive.sh stops. Tell the person you are working with and let them decide. Do not run it another way." >&2
  exit 2
}

# A command's name: not the end of a longer word. An option or a target: followed by a space or the end.
word='(^|[^A-Za-z0-9_.-])'
end='([[:space:]]|$)'
home='(~|\$HOME|\$\{HOME\}|/(Users|home)/[^/[:space:]*]+)'

printf '%s\n' "$lines" | grep -E -e "${word}rm[[:space:]]" |
  grep -E -e "[[:space:]](-[A-Za-z]*[rR][A-Za-z]*|--recursive)$end" |
  grep -E -e "[[:space:]](-[A-Za-z]*f[A-Za-z]*|--force)$end" |
  grep -E -q -e "[[:space:]](/\\*?|$home(/\\*?)?)$end" &&
  blocked '`rm -rf` on `/` or a home folder'

printf '%s\n' "$lines" |
  grep -E -q -e "${word}git[[:space:]](.*[[:space:]])?push[[:space:]](.*[[:space:]])?(--force|-[A-Za-z]*f[A-Za-z]*)$end" &&
  blocked '`git push --force`'

printf '%s\n' "$lines" |
  grep -E -q -e "${word}git[[:space:]](.*[[:space:]])?reset[[:space:]](.*[[:space:]])?--hard$end" &&
  blocked '`git reset --hard`'

printf '%s\n' "$lines" | tr '\n' ' ' |
  grep -E -i -q -e '(^|[^A-Za-z0-9_])drop[[:space:]]+(database|table)([^A-Za-z0-9_]|$)' &&
  blocked '`DROP DATABASE` or `DROP TABLE`'

exit 0
