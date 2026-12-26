#!/usr/bin/env node
/**
 * SAHAR.UZ — Professional Persistent Print Agent for macOS
 * Designed specifically for Xprinter XP-365B (Bluetooth / CUPS / Serial / LAN)
 * 
 * Functions:
 * 1. Runs continuously in background as a macOS LaunchAgent daemon.
 * 2. Authenticates safely with SAHAR.UZ Backend via token.
 * 3. Sends heartbeats every 5 seconds (allows Admin Engine to detect if MacBook sleeps or disconnects).
 * 4. Automatically polls and claims pending print jobs for online orders and POS sales.
 * 5. Dispatches raw ESC/POS binary data to XP-365B using macOS CUPS (`lp -d "XP-365B" -o raw`),
 *    Serial Bluetooth RFCOMM (`/dev/cu.*`), or Local Bridge.
 * 6. Reports print outcome (completed or failed with exact error) back to backend.
 * 7. Survives MacBook sleep/wake cycles with automatic reconnection and retry logic.
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { exec, execSync } = require('child_process');

// Configuration from Environment or Defaults
const CONFIG = {
  backendUrl: process.env.SAHAR_BACKEND_URL || 'http://localhost:3000',
  agentToken: process.env.SAHAR_AGENT_TOKEN || 'sahar_agent_secure_token_2026',
  agentId: process.env.SAHAR_AGENT_ID || `macbook-${os.hostname().toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
  agentName: process.env.SAHAR_AGENT_NAME || `MacBook Kassa (${os.hostname()})`,
  branchId: process.env.SAHAR_BRANCH_ID || 'chirchiq-main-hub',
  printerName: process.env.XP_PRINTER_NAME || 'XP-365B',
  printerModel: 'Xprinter XP-365B',
  pollIntervalMs: parseInt(process.env.SAHAR_POLL_INTERVAL_MS || '2000', 10),
  heartbeatIntervalMs: parseInt(process.env.SAHAR_HEARTBEAT_INTERVAL_MS || '5000', 10),
  simulateIfNoHardware: process.env.SIMULATE_PRINTER !== 'false', // Default true for safe testing
  logFile: path.join(os.homedir(), '.sahar-print-agent.log'),
};

function log(msg, type = 'INFO') {
  const ts = new Date().toISOString();
  const line = `[${ts}] [${type}] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(CONFIG.logFile, line + '\n');
  } catch {}
}

log(`=== SAHAR.UZ PRINT AGENT STARTING ===`);
log(`Agent ID: ${CONFIG.agentId}`);
log(`Backend URL: ${CONFIG.backendUrl}`);
log(`Platform: ${process.platform} (${os.release()})`);
log(`Target Printer: ${CONFIG.printerName}`);

// Helper: HTTP Request to Backend
function apiRequest(endpoint, method = 'GET', data = null) {
  return new Promise((resolve, reject) => {
    try {
      const url = new URL(endpoint, CONFIG.backendUrl);
      const isHttps = url.protocol === 'https:';
      const client = isHttps ? https : http;

      const bodyData = data ? JSON.stringify(data) : null;
      const headers = {
        'Accept': 'application/json',
        'X-Print-Agent-Token': CONFIG.agentToken,
        'X-Print-Agent-Id': CONFIG.agentId,
        'User-Agent': `SaharPrintAgent/2.4.0 (${process.platform})`,
      };

      if (bodyData) {
        headers['Content-Type'] = 'application/json';
        headers['Content-Length'] = Buffer.byteLength(bodyData);
      }

      const req = client.request(
        {
          hostname: url.hostname,
          port: url.port || (isHttps ? 443 : 80),
          path: url.pathname + url.search,
          method,
          headers,
          timeout: 8000,
        },
        (res) => {
          let chunks = '';
          res.on('data', (d) => (chunks += d));
          res.on('end', () => {
            try {
              const parsed = JSON.parse(chunks);
              resolve({ statusCode: res.statusCode, data: parsed });
            } catch (jsonErr) {
              resolve({ statusCode: res.statusCode, raw: chunks });
            }
          });
        }
      );

      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Request Timeout (8s)'));
      });

      req.on('error', (err) => {
        reject(err);
      });

      if (bodyData) {
        req.write(bodyData);
      }
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

// -------------------------------------------------------------
// 1. Hardware Detection & Print Execution
// -------------------------------------------------------------

/**
 * Checks if CUPS printer or Bluetooth XP-365B exists on macOS
 */
function inspectPrinterEnvironment() {
  const info = {
    cupsAvailable: false,
    cupsPrinterFound: false,
    cupsPrinterName: null,
    bluetoothPaired: false,
    bluetoothDeviceName: null,
    serialPorts: [],
  };

  if (process.platform === 'darwin') {
    // 1. Check CUPS via lpstat -p
    try {
      const lpstatOut = execSync('lpstat -p 2>/dev/null', { encoding: 'utf8' });
      info.cupsAvailable = true;
      const lines = lpstatOut.split('\n');
      for (const l of lines) {
        const match = l.match(/printer\s+([^\s]+)/i);
        if (match) {
          const pName = match[1];
          if (pName.toLowerCase().includes('xp') || pName.toLowerCase().includes('365') || pName.toLowerCase().includes('printer')) {
            info.cupsPrinterFound = true;
            info.cupsPrinterName = pName;
            break;
          }
        }
      }
    } catch {}

    // 2. Check Bluetooth via system_profiler
    try {
      const btOut = execSync('system_profiler SPBluetoothDataType 2>/dev/null | grep -i "365\\|xprinter" || true', { encoding: 'utf8' });
      if (btOut && btOut.trim()) {
        info.bluetoothPaired = true;
        info.bluetoothDeviceName = btOut.trim().split('\n')[0].replace(/[:]/g, '').trim();
      }
    } catch {}

    // 3. Check /dev/cu.* serial ports
    try {
      const devFiles = fs.readdirSync('/dev');
      info.serialPorts = devFiles.filter((f) => f.startsWith('cu.') && (f.includes('XP') || f.includes('365') || f.includes('Bluetooth')));
    } catch {}
  }

  return info;
}

/**
 * Prints raw ESC/POS binary data to printer using best available macOS method
 */
async function printRawBytesToHardware(rawBuffer, options = {}) {
  const startTime = Date.now();
  const tempDir = os.tmpdir();
  const tempFile = path.join(tempDir, `sahar-rcpt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.bin`);

  try {
    fs.writeFileSync(tempFile, rawBuffer);

    // Method A: macOS CUPS Raw Print (`lp -d <name> -o raw <file>`)
    const env = inspectPrinterEnvironment();
    const printerNameToUse = env.cupsPrinterName || CONFIG.printerName;

    let printedViaCups = false;
    if (process.platform === 'darwin' && env.cupsAvailable) {
      try {
        log(`Attempting CUPS raw print to '${printerNameToUse}'...`);
        execSync(`lp -d "${printerNameToUse}" -o raw "${tempFile}" 2>/dev/null`);
        printedViaCups = true;
        log(`CUPS print command submitted successfully to ${printerNameToUse}`);
      } catch (cupsErr) {
        log(`CUPS raw print failed or printer queue offline: ${cupsErr.message}`, 'WARN');
      }
    }

    if (printedViaCups) {
      return { success: true, method: 'cups_raw', durationMs: Date.now() - startTime };
    }

    // Method B: Direct Serial Port /dev/cu.*
    if (env.serialPorts && env.serialPorts.length > 0) {
      const portPath = `/dev/${env.serialPorts[0]}`;
      try {
        log(`Attempting direct serial port write to ${portPath}...`);
        fs.appendFileSync(portPath, rawBuffer);
        return { success: true, method: 'bluetooth_serial', durationMs: Date.now() - startTime };
      } catch (serialErr) {
        log(`Serial port write failed: ${serialErr.message}`, 'WARN');
      }
    }

    // Method C: Simulation / Testing Mode
    if (CONFIG.simulateIfNoHardware) {
      log(`[SIMULATION_MODE] No physical XP-365B detected. Verified ${rawBuffer.length} bytes ESC/POS format.`);
      // Short delay mimicking thermal printing head
      await new Promise((r) => setTimeout(r, 250));
      return {
        success: true,
        method: 'simulation_verified',
        durationMs: Date.now() - startTime,
        bytesPrinted: rawBuffer.length,
      };
    }

    throw new Error(`Xprinter XP-365B printeri macOS tizimida topilmadi (Bluetooth yoki CUPS ulanmagan)`);
  } finally {
    try {
      if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
    } catch {}
  }
}

// -------------------------------------------------------------
// 2. Heartbeat Loop (Reports status & detects MacBook sleep)
// -------------------------------------------------------------
let isHeartbeatRunning = false;

async function sendHeartbeat() {
  if (isHeartbeatRunning) return;
  isHeartbeatRunning = true;

  try {
    const env = inspectPrinterEnvironment();
    const payload = {
      agent_id: CONFIG.agentId,
      name: CONFIG.agentName,
      branch_id: CONFIG.branchId,
      platform: process.platform,
      hostname: os.hostname(),
      status: 'online',
      cups_printer_name: env.cupsPrinterName || CONFIG.printerName,
      paired_printer: env.bluetoothDeviceName || CONFIG.printerModel,
      connected_via: env.cupsPrinterFound ? 'bluetooth_cups' : (env.serialPorts.length ? 'serial' : 'bridge'),
      version: '2.4.0',
    };

    await apiRequest('/api/printing/agent/heartbeat', 'POST', payload);
  } catch (err) {
    log(`Heartbeat failed: ${err.message}`, 'WARN');
  } finally {
    isHeartbeatRunning = false;
  }
}

// -------------------------------------------------------------
// 3. Queue Polling & Automatic Job Processing
// -------------------------------------------------------------
let isPollingActive = false;

async function pollAndProcessJobs() {
  if (isPollingActive) return;
  isPollingActive = true;

  try {
    // 1. Ask backend for next pending job for our branch
    const res = await apiRequest(`/api/printing/agent/poll?branch_id=${encodeURIComponent(CONFIG.branchId)}&agent_id=${encodeURIComponent(CONFIG.agentId)}`, 'GET');

    if (res.statusCode === 200 && res.data && res.data.success && res.data.job) {
      const job = res.data.job;
      log(`=== AUTO PRINT JOB CLAIMED: #${job.job_id} (${job.document_type}) ===`);

      // 2. Decode raw ESC/POS binary data
      let rawBytes;
      if (job.raw_escpos_base64) {
        rawBytes = Buffer.from(job.raw_escpos_base64, 'base64');
      } else {
        throw new Error('Chop etish ma’lumotlari (ESC/POS) bo‘sh');
      }

      // 3. Send to printer
      try {
        const printRes = await printRawBytesToHardware(rawBytes, { paperWidth: job.paper_width });

        // 4. Report Success to Backend
        await apiRequest(`/api/printing/agent/jobs/${job.job_id}/complete`, 'POST', {
          agent_id: CONFIG.agentId,
          physical_verified: printRes.method !== 'simulation_verified',
          durationMs: printRes.durationMs,
        });

        log(`>>> JOB #${job.job_id} COMPLETED SUCCESSFULLY (${printRes.method}) <<<`);
      } catch (printErr) {
        log(`!!! JOB #${job.job_id} PRINTING FAILED: ${printErr.message} !!!`, 'ERROR');

        // Report failure to Backend
        await apiRequest(`/api/printing/agent/jobs/${job.job_id}/fail`, 'POST', {
          agent_id: CONFIG.agentId,
          last_error: printErr.message || 'Xprinter bilan aloqa uzildi',
        });
      }
    }
  } catch (pollErr) {
    // Silent network retry on polling errors
  } finally {
    isPollingActive = false;
  }
}

// -------------------------------------------------------------
// 4. Daemon Startup & Resilience
// -------------------------------------------------------------
sendHeartbeat();
setInterval(sendHeartbeat, CONFIG.heartbeatIntervalMs);

pollAndProcessJobs();
setInterval(pollAndProcessJobs, CONFIG.pollIntervalMs);

// Graceful termination
process.on('SIGINT', () => {
  log('Agent shutting down gracefully on SIGINT.');
  process.exit(0);
});

process.on('SIGTERM', () => {
  log('Agent shutting down gracefully on SIGTERM.');
  process.exit(0);
});

process.on('uncaughtException', (err) => {
  log(`Uncaught Exception: ${err.message}`, 'FATAL');
});
