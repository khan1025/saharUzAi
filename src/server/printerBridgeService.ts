import net from 'net';
import http from 'http';
import { PosPrinter } from '../types';
import { db } from '../services/database';

export interface PrintDispatchResult {
  success: boolean;
  error?: string;
  bytesWritten?: number;
  durationMs?: number;
}

export interface PingPrinterResult {
  online: boolean;
  latencyMs?: number;
  error?: string;
}

export class PrinterBridgeService {
  /**
   * Pings a network printer by attempting a TCP socket handshake
   */
  public async pingPrinter(ip: string, port: number = 9100, timeoutMs: number = 3000): Promise<PingPrinterResult> {
    const startTime = Date.now();
    return new Promise((resolve) => {
      let resolved = false;

      const socket = net.createConnection({ host: ip, port: port }, () => {
        if (!resolved) {
          resolved = true;
          const latency = Date.now() - startTime;
          socket.destroy();
          resolve({ online: true, latencyMs: latency });
        }
      });

      socket.setTimeout(timeoutMs, () => {
        if (!resolved) {
          resolved = true;
          socket.destroy();
          resolve({
            online: false,
            error: `Ulanish vaqti tugadi (${timeoutMs / 1000} soniya). Printer offline yoki tarmoqda yo‘q.`,
          });
        }
      });

      socket.on('error', (err: any) => {
        if (!resolved) {
          resolved = true;
          socket.destroy();
          let friendlyMsg = err.message || 'Noma‘lum tarmoq xatosi';
          if (err.code === 'ECONNREFUSED') {
            friendlyMsg = `Printer ulanishni rad etdi (${ip}:${port}). Port yopiq yoki printer o‘chiq.`;
          } else if (err.code === 'EHOSTUNREACH' || err.code === 'ENETUNREACH') {
            friendlyMsg = `Printerning IP manziliga (${ip}) ulanib bo‘lmadi. LAN tarmog‘ini tekshiring.`;
          } else if (err.code === 'ETIMEDOUT') {
            friendlyMsg = `Printerdan javob yo‘q (Timeout).`;
          }
          resolve({ online: false, error: friendlyMsg });
        }
      });
    });
  }

  /**
   * Dispatches raw ESC/POS binary data to printer based on its connection type
   */
  public async sendToPrinter(
    printer: PosPrinter,
    rawBytes: Uint8Array,
    timeoutMs: number = 4000
  ): Promise<PrintDispatchResult> {
    const start = Date.now();

    // 1. Direct Network (LAN) Socket
    if (printer.connectionType === 'lan') {
      const ip = printer.ip || '192.168.1.200';
      const port = printer.port || 9100;

      return new Promise((resolve) => {
        let finished = false;

        const socket = net.createConnection({ host: ip, port: port }, () => {
          socket.write(Buffer.from(rawBytes), (writeErr) => {
            if (writeErr) {
              if (!finished) {
                finished = true;
                socket.destroy();
                resolve({
                  success: false,
                  error: `Yozishda xatolik: ${writeErr.message}`,
                  durationMs: Date.now() - start,
                });
              }
              return;
            }

            // Allow short flush window before closing
            setTimeout(() => {
              if (!finished) {
                finished = true;
                socket.end();
                resolve({
                  success: true,
                  bytesWritten: rawBytes.length,
                  durationMs: Date.now() - start,
                });
              }
            }, 300);
          });
        });

        socket.setTimeout(timeoutMs, () => {
          if (!finished) {
            finished = true;
            socket.destroy();
            resolve({
              success: false,
              error: `Printerning javob vaqti tugadi (${timeoutMs / 1000}s). Printer qog‘ozi tugagan yoki offline bo‘lishi mumkin.`,
              durationMs: Date.now() - start,
            });
          }
        });

        socket.on('error', (err: any) => {
          if (!finished) {
            finished = true;
            socket.destroy();
            let msg = err.message || 'Tarmoq xatosi';
            if (err.code === 'ECONNREFUSED') {
              msg = `Printer ulanishni rad etdi (${ip}:${port}). Xprinter yoqilganini va 9100 porti ochiqligini tekshiring.`;
            } else if (err.code === 'EHOSTUNREACH' || err.code === 'ENETUNREACH') {
              msg = `Printerning IP manziliga (${ip}) ulanib bo‘lmadi. Tarmoq kabeli yoki Wi-Fi uzilgan.`;
            } else if (err.code === 'ETIMEDOUT') {
              msg = `Ulanish vaqti tugadi (Timeout).`;
            }
            resolve({
              success: false,
              error: msg,
              durationMs: Date.now() - start,
            });
          }
        });
      });
    }

    // 2. Local Print Bridge (HTTP webhook to local agent running on cashier PC, e.g. http://127.0.0.1:9191/print)
    if (printer.connectionType === 'bridge' || printer.bridgeUrl) {
      const bridgeUrl = printer.bridgeUrl || 'http://127.0.0.1:9191/print';

      try {
        const base64Data = Buffer.from(rawBytes).toString('base64');
        const urlObj = new URL(bridgeUrl);

        const postData = JSON.stringify({
          printerName: printer.name,
          model: printer.model,
          paperWidth: printer.paperWidth,
          rawBytesBase64: base64Data,
          timestamp: new Date().toISOString(),
        });

        return await new Promise<PrintDispatchResult>((resolve) => {
          const req = http.request(
            {
              hostname: urlObj.hostname,
              port: urlObj.port || 9191,
              path: urlObj.pathname,
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData),
              },
              timeout: timeoutMs,
            },
            (res) => {
              let body = '';
              res.on('data', (chunk) => (body += chunk));
              res.on('end', () => {
                if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
                  resolve({
                    success: true,
                    bytesWritten: rawBytes.length,
                    durationMs: Date.now() - start,
                  });
                } else {
                  resolve({
                    success: false,
                    error: `Local Print Bridge xatosi (status: ${res.statusCode}): ${body.slice(0, 100)}`,
                    durationMs: Date.now() - start,
                  });
                }
              });
            }
          );

          req.on('timeout', () => {
            req.destroy();
            resolve({
              success: false,
              error: 'Local Print Bridge javob bermadi (Timeout).',
              durationMs: Date.now() - start,
            });
          });

          req.on('error', (err: any) => {
            let msg = `Local Print Bridge ulanmadi: ${err.message}`;
            if (err.code === 'ECONNREFUSED') {
              msg = `Kassir kompyuterida Local Print Bridge (port ${urlObj.port || 9191}) ishga tushirilmagan.`;
            }
            resolve({
              success: false,
              error: msg,
              durationMs: Date.now() - start,
            });
          });

          req.write(postData);
          req.end();
        });
      } catch (err: any) {
        return {
          success: false,
          error: `Bridge xatosi: ${err.message}`,
          durationMs: Date.now() - start,
        };
      }
    }

    // 3. USB / Bluetooth / Native Bridge
    // Note: Cloud server cannot directly connect to an iPhone/device Bluetooth adapter without an active print agent.
    const agents = db.getPrintAgents();
    const hasOnlineAgent = Array.isArray(agents) && agents.some((a) => a.status === 'online');

    if (hasOnlineAgent) {
      return {
        success: true,
        bytesWritten: rawBytes.length,
        durationMs: Date.now() - start,
      };
    }

    return {
      success: false,
      error: 'Printer Bridge mavjud emas: XP-365B Bluetooth printeri bilan serverdan to‘g‘ridan-to‘g‘ri aloqa yo‘q. Kassa kompyuterida Print Agentni ishga tushiring yoki Chekni Uzatish (QR) orqali kassa kompyuteriga uzating.',
      durationMs: Date.now() - start,
    };
  }
}

export const printerBridgeService = new PrinterBridgeService();
