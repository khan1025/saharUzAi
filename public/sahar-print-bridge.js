/**
 * SAHAR.UZ - Local Thermal Print Bridge (Micro-Daemon)
 * Ushbu skript kassir kompyuterida (Windows / macOS / Linux) USB yoki Tarmoq Xprinter'ga
 * to‘g‘ridan-to‘g‘ri chek va yorliqlarni chop etish uchun xizmat qiladi.
 *
 * Ishga tushirish:
 *   node sahar-print-bridge.js
 */

const http = require('http');
const fs = require('fs');
const net = require('net');

const PORT = process.env.BRIDGE_PORT || 9191;
const DEFAULT_PRINTER_IP = process.env.PRINTER_IP || '127.0.0.1';
const DEFAULT_PRINTER_PORT = process.env.PRINTER_PORT || 9100;

const server = http.createServer((req, res) => {
  // Enable CORS for web POS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  // Health check
  if (req.url === '/ping' || req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', bridge: 'SAHAR.UZ Local Print Bridge v1.0', port: PORT }));
    return;
  }

  // Print endpoint
  if (req.url === '/print' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      try {
        const payload = JSON.parse(body);
        const rawBase64 = payload.rawBytesBase64;
        if (!rawBase64) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, error: 'rawBytesBase64 maydoni talab qilinadi' }));
          return;
        }

        const buffer = Buffer.from(rawBase64, 'base64');
        console.log(`[SAHAR Print Bridge] Chop etish qabul qilindi: ${payload.printerName || 'Xprinter'} (${buffer.length} bayt)`);

        // If direct USB device is configured on Linux (e.g. /dev/usb/lp0)
        if (process.platform === 'linux' && fs.existsSync('/dev/usb/lp0')) {
          fs.writeFileSync('/dev/usb/lp0', buffer);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true, target: '/dev/usb/lp0', bytes: buffer.length }));
          return;
        }

        // If Windows raw printer (spooling or net socket)
        const targetIp = payload.ip || DEFAULT_PRINTER_IP;
        const targetPort = payload.port || DEFAULT_PRINTER_PORT;

        const socket = net.createConnection({ host: targetIp, port: targetPort }, () => {
          socket.write(buffer, () => {
            setTimeout(() => {
              socket.end();
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ success: true, bytes: buffer.length }));
            }, 200);
          });
        });

        socket.on('error', (err) => {
          console.error('[SAHAR Print Bridge] Soket xatosi:', err.message);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, error: err.message }));
        });
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`=========================================`);
  console.log(` SAHAR.UZ Local Print Bridge ishga tushdi`);
  console.log(` Port: http://127.0.0.1:${PORT}`);
  console.log(` Holat: Tayyor (Ready for ESC/POS printing)`);
  console.log(`=========================================`);
});
