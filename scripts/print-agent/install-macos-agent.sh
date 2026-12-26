#!/bin/bash
# ==============================================================================
# SAHAR.UZ — macOS Xprinter XP-365B Print Agent One-Click Installer
# Run this on the store's MacBook to install the permanent background agent
# ==============================================================================

set -e

echo "=========================================================="
echo "      SAHAR.UZ — AVTOMATIK CHOP ETISH AGENTINI O'RNATISH   "
echo "      Xprinter XP-365B (Bluetooth / CUPS / Serial)       "
echo "=========================================================="

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AGENT_SCRIPT="$SCRIPT_DIR/sahar-print-agent.js"
PLIST_SRC="$SCRIPT_DIR/com.sahar.printagent.plist"
LAUNCH_AGENTS_DIR="$HOME/Library/LaunchAgents"
TARGET_PLIST="$LAUNCH_AGENTS_DIR/com.sahar.printagent.plist"

# 1. Check Node.js
if ! command -v node >/dev/null 2>&1; then
    echo "❌ Node.js topilmadi. Iltimos avval Node.js o'rnating (https://nodejs.org)."
    exit 1
fi

NODE_PATH=$(which node)
echo "✅ Node.js aniqlandi: $NODE_PATH"

# 2. Check Xprinter XP-365B in CUPS
echo "🔍 Xprinter XP-365B tekshirilmoqda..."
if command -v lpstat >/dev/null 2>&1; then
    PRINTERS=$(lpstat -p 2>/dev/null || true)
    echo "Mavjud CUPS printerlari:"
    echo "$PRINTERS"
fi

# 3. Create LaunchAgents folder if needed
mkdir -p "$LAUNCH_AGENTS_DIR"

# 4. Prepare Plist with user's node path
sed "s|/usr/local/bin/node|$NODE_PATH|g" "$PLIST_SRC" > "$TARGET_PLIST"
sed -i '' "s|/usr/local/bin/sahar-print-agent.js|$AGENT_SCRIPT|g" "$TARGET_PLIST"

chmod +x "$AGENT_SCRIPT"

# 5. Unload old agent if already loaded
launchctl unload "$TARGET_PLIST" 2>/dev/null || true

# 6. Load new agent into macOS launchd
launchctl load -w "$TARGET_PLIST"

echo "=========================================================="
echo "🎉 SAHAR.UZ Print Agent muvaffaqiyatli o'rnatildi va ishga tushirildi!"
echo "📍 Agent doimiy fon rejimida ishlaydi."
echo "🔄 MacBook qayta yoqilganda ham avtomatik ishga tushadi."
echo "📄 Log fayl: $HOME/.sahar-print-agent.log"
echo "=========================================================="
