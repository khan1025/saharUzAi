#!/bin/bash
# Run Print Agent directly in terminal for debugging or foreground mode
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export SAHAR_BACKEND_URL="${SAHAR_BACKEND_URL:-http://localhost:3000}"
export SAHAR_AGENT_TOKEN="${SAHAR_AGENT_TOKEN:-sahar_agent_secure_token_2026}"
export XP_PRINTER_NAME="${XP_PRINTER_NAME:-XP-365B}"

node "$SCRIPT_DIR/sahar-print-agent.js"
