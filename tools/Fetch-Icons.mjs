// Fetch-Icons.mjs - one-time (or on-demand) download of original app icons listed by Get-LaunchPoints.mjs.
// Reads data/launchpoints.json, downloads each app's largeIcon (fallback: icon) from the TV's own /resources server
// over HTTPS with the TV certificate PINNED (exact leaf fingerprint), writes data/icons_raw/<id>.png.
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const host = process.argv[2] || (process.env.CLEANLG_TV_IP || '192.0.2.10');
const pin = JSON.parse(fs.readFileSync(path.join(here, 'secrets', `tv-cert-${host}.json`), 'utf8'));
const leafFp = pin[0].fp;
const lp = JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'launchpoints.json'), 'utf8'));
const outDir = path.join(here, '..', 'data', 'icons_raw'); fs.mkdirSync(outDir, { recursive: true });

function get(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    if (u.hostname !== host) return reject(new Error('refusing non-TV host ' + u.hostname));
    const req = https.get({ host: u.hostname, port: u.port || 443, path: u.pathname, rejectUnauthorized: false, timeout: 10000 }, res => {
      const cert = res.socket.getPeerCertificate();
      if (!cert || cert.fingerprint256 !== leafFp) { res.destroy(); return reject(new Error('PIN MISMATCH')); }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const chunks = []; let n = 0;
      res.on('data', c => { n += c.length; if (n > 2e6) { req.destroy(); reject(new Error('too large')); } else chunks.push(c); });
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')));
  });
}

const seen = new Set();
for (const p of lp) {
  if (p.id === 'com.cleanlg.ultimate' || seen.has(p.id)) continue; seen.add(p.id);
  const url = [p.largeIcon, p.icon].find(u => /^https:\/\//.test(u || ''));
  if (!url) { console.log('NO ICON URL', p.id); continue; }
  try { const b = await get(url); fs.writeFileSync(path.join(outDir, p.id + '.png'), b); console.log('OK', p.id, b.length, 'bytes', b.slice(1, 4).toString() === 'PNG' ? 'PNG' : 'not-PNG'); }
  catch (e) { console.log('FAIL', p.id, e.message); }
}
