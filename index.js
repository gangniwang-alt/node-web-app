const http = require('http');
const net = require('net');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const UUID = (process.env.UUID || 'b831381d-6324-4d53-ad4f-8cda48b30811').replace(/-/g, '');
const uuidBytes = Buffer.from(UUID, 'hex');
// NODE_LIST env: "name|host,name|host" filled after domains known
function sub() {
  const list = (process.env.NODE_LIST || '').split(',').filter(Boolean);
  const links = list.map((item) => {
    const [name, host] = item.split('|');
    const u = process.env.UUID || 'b831381d-6324-4d53-ad4f-8cda48b30811';
    return `vless://${u}@${host}:443?encryption=none&security=tls&sni=${host}&type=ws&host=${host}&path=%2Fws#${encodeURIComponent(name)}`;
  });
  return Buffer.from(links.join('\n')).toString('base64');
}
const server = http.createServer((req, res) => {
  if (req.url === '/sub') { res.writeHead(200, {'Content-Type':'text/plain'}); res.end(sub()); }
  else { res.writeHead(200, {'Content-Type':'text/plain'}); res.end('ok'); }
});
const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', (ws) => {
  ws.once('message', (msg) => {
    try {
      const buf = Buffer.from(msg);
      if (!buf.subarray(1, 17).equals(uuidBytes)) return ws.close();
      let i = buf[17] + 19;
      const cmd = buf[i]; i += 1;
      const port = buf.readUInt16BE(i); i += 2;
      const atyp = buf[i]; i += 1;
      let host;
      if (atyp === 1) { host = [...buf.subarray(i, i+4)].join('.'); i += 4; }
      else if (atyp === 2) { const len = buf[i]; i += 1; host = buf.subarray(i, i+len).toString(); i += len; }
      else if (atyp === 3) { host = buf.subarray(i, i+16).toString('hex').replace(/(.{4})/g, '$1:').slice(0, -1); i += 16; }
      else return ws.close();
      if (cmd !== 1) return ws.close();
      const remote = net.connect(port, host, () => {
        ws.send(Buffer.from([buf[0], 0]));
        if (i < buf.length) remote.write(buf.subarray(i));
        ws.on('message', (d) => remote.write(d));
        remote.on('data', (d) => ws.readyState === 1 && ws.send(d));
      });
      remote.on('error', () => ws.close());
      ws.on('close', () => remote.destroy());
    } catch { ws.close(); }
  });
});
server.listen(PORT, () => console.log('listening', PORT));
