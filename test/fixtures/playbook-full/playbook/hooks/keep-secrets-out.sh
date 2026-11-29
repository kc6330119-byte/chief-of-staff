#!/bin/sh

# Purpose: Keep credentials out of the conversation.
# Blocks: Reading `.env` files and anything under `secrets/`.
# Tool: Read
# Last reviewed: 2026-08-15

# It reads the tool call from stdin and exits 2 to block it.
input=$(cat)
case "$input" in
  *'/.env"'*|*'/secrets/'*)
    echo "Blocked by the team playbook: this file may hold credentials." >&2
    exit 2 ;;
esac
exit 0
