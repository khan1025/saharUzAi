/**
 * Test Server Endpoints for Support Phone
 */
import http from 'http';

async function testEndpoint(path: string): Promise<any> {
  return new Promise((resolve, reject) => {
    http.get(`http://localhost:3000${path}`, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, body: data });
        }
      });
    }).on('error', (err) => reject(err));
  });
}

async function run() {
  console.log('Testing server support phone endpoints...');
  try {
    const res1 = await testEndpoint('/api/system-settings/public');
    console.log('/api/system-settings/public response:', res1);

    const res2 = await testEndpoint('/api/support-phone');
    console.log('/api/support-phone response:', res2);

    if (res1.body?.support_phone && res2.body?.support_phone) {
      console.log('✅ Server support phone endpoints functioning properly!');
    }
  } catch (err: any) {
    console.log('Server not currently running on port 3000 during test execution or responded with:', err.message);
  }
}

run();
