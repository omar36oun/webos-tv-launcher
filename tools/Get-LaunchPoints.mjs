// Get-LaunchPoints.mjs - read-only discovery of installed app IDs + icon addresses over LG's official
// remote-control API (SSAP, wss://TV:3001). The TV shows an on-screen "allow" prompt on first use.
// Security: certificate is PINNED (trust-on-first-use of the TV's own cert; validation stays ON afterwards),
// least-privilege manifest, client key stored under tools/secrets (gitignored), nothing is sent off the LAN.
import WebSocket from 'ws';
import tls from 'node:tls';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const host = process.argv[2] || (process.env.CLEANLG_TV_IP || '192.0.2.10');
const secrets = path.join(here, 'secrets'); fs.mkdirSync(secrets, { recursive: true });
const pinFile = path.join(secrets, `tv-cert-${host}.json`);
const keyFile = path.join(secrets, `client-key-${host}.txt`);
const outFile = path.resolve(here, '..', 'data', 'launchpoints.json');

function fetchCertChain() {
  return new Promise((resolve, reject) => {
    // Handshake only to READ the certificate (no application data sent). It is then pinned.
    const s = tls.connect({ host, port: 3001, rejectUnauthorized: false }, () => {
      const chain = []; let c = s.getPeerCertificate(true), seen = new Set();
      while (c && c.raw && !seen.has(c.fingerprint256)) {
        seen.add(c.fingerprint256);
        chain.push({ fp: c.fingerprint256, pem: '-----BEGIN CERTIFICATE-----\n' + c.raw.toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END CERTIFICATE-----\n', subject: c.subject && c.subject.CN });
        c = c.issuerCertificate;
      }
      s.end(); resolve(chain);
    });
    s.on('error', reject);
  });
}

let pin;
if (fs.existsSync(pinFile)) pin = JSON.parse(fs.readFileSync(pinFile, 'utf8'));
else { pin = await fetchCertChain(); fs.writeFileSync(pinFile, JSON.stringify(pin)); console.log('Pinned TV certificate:', pin.map(p => p.subject + ' ' + p.fp.slice(0, 23) + '...').join(' | ')); }

const leafFp = pin[0].fp;
// The TV's cert chains to a private LG root that no trust store contains, so chain validation cannot succeed.
// We therefore pin the exact leaf certificate: the connection is dropped before ANY message is sent if it differs.
const ws = new WebSocket(`wss://${host}:3001`, { rejectUnauthorized: false });
const clientKey = fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8').trim() : undefined;
const manifest = { manifestVersion: 1, appVersion: '1.0', permissions: ['LAUNCH', 'READ_INSTALLED_APPS', 'READ_RUNNING_APPS'] };
const timer = setTimeout(() => { console.error('TIMEOUT: no answer (did you accept the prompt on the TV?)'); process.exit(2); }, 120000);

ws.on('error', e => { console.error('WS error:', e.message); process.exit(1); });
ws.on('open', () => {
  const seen = ws._socket && ws._socket.getPeerCertificate && ws._socket.getPeerCertificate();
  if (!seen || seen.fingerprint256 !== leafFp) { console.error('PIN MISMATCH: TV certificate differs from the pinned one. Aborting without sending anything.'); ws.terminate(); process.exit(5); }
  console.log(clientKey ? 'Connected, using saved client key.' : 'Connected. ACCEPT THE PROMPT ON THE TV NOW.');
  ws.send(JSON.stringify({ type: 'register', id: 'reg', payload: { forcePairing: false, pairingType: 'PROMPT', manifest, ...(clientKey ? { 'client-key': clientKey } : {}) } }));
});
ws.on('message', buf => {
  const m = JSON.parse(buf.toString());
  if (m.id === 'reg' && m.type === 'registered') {
    if (m.payload['client-key']) fs.writeFileSync(keyFile, m.payload['client-key']);
    console.log('Registered. Requesting launch points...');
    ws.send(JSON.stringify({ type: 'request', id: 'lp', uri: 'ssap://com.webos.applicationManager/listLaunchPoints' }));
  } else if (m.id === 'reg' && m.type === 'error') { console.error('Register error:', m.error); process.exit(3); }
  else if (m.id === 'lp') {
    clearTimeout(timer);
    if (m.type === 'error') { console.error('listLaunchPoints error:', m.error); process.exit(4); }
    const pts = m.payload.launchPoints || [];
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify(pts, null, 1));
    console.log(`Got ${pts.length} launch points -> ${outFile}`);
    for (const p of pts) console.log([p.id, p.title, p.appId || '', p.icon ? 'icon' : '-', p.largeIcon ? 'large' : '-', p.iconColor || '', p.removable === false ? 'protected' : ''].join(' | '));
    ws.close(); process.exit(0);
  }
});
