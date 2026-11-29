#!/bin/sh
# Purpose: Keep the shared history as it is.
# Blocks: `git push --force` and `git push -f`, on any branch.
# Tool: Bash
# Last reviewed: 2026-10-01
#
# It reads the tool call from stdin and exits 2 to block it.
input=$(cat)
case "$input" in
  *"git push --force"*|*"git push -f"*)
    echo "Blocked by the team playbook: a forced push rewrites the shared history. Ask in the team channel first." >&2
    exit 2 ;;
esac
exit 0
