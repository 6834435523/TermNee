const http = require('node:http');
const { createHash, randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { Readable } = require('node:stream');
const { DatabaseSync } = require('node:sqlite');
const { worker } = require('./build.cjs');
const port = Number(process.env.PLANNER_PORT || 4173);

async function start() {
  const code = Buffer.from(worker()).toString('base64');
  const site = (await import(`data:text/javascript;base64,${code}`)).default;
  const database = new DatabaseSync(':memory:');
  database.exec(readFileSync(require.resolve('./drizzle/0000_account_plans.sql'), 'utf8'));
  const env = { DB: { prepare(sql) {
    const statement = database.prepare(sql);
    return { bind: (...values) => ({ first: async () => statement.get(...values), run: async () => statement.run(...values) }) };
  } } };
  const origin = `http://127.0.0.1:${port}`;
  const server = http.createServer(async (incoming, outgoing) => {
    try {
      const url = new URL(incoming.url, origin);
      if (incoming.headers.host !== new URL(origin).host || url.origin !== origin) return outgoing.writeHead(403).end();
      if (url.pathname === '/__local-demo' && incoming.method === 'GET') {
        if (incoming.headers['sec-fetch-site'] === 'cross-site') return outgoing.writeHead(403).end();
        const token = randomBytes(32).toString('base64url');
        const hash = createHash('sha256').update(token).digest('base64url');
        const id = url.searchParams.get('account') === 'b' ? 'demo-b' : 'demo-a';
        database.prepare('INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hash, id, Date.now() + 3_600_000);
        return outgoing.writeHead(303, { location: '/', 'set-cookie': `__Host-termnee_session=${token}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=3600`, 'cache-control': 'no-store' }).end();
      }
      const content = ['GET', 'HEAD'].includes(incoming.method) ? {} : { body: Readable.toWeb(incoming), duplex: 'half' };
      const response = await site.fetch(new Request(url, { method: incoming.method, headers: incoming.headers, ...content }), env);
      const headers = Object.fromEntries(response.headers);
      if (response.headers.has('set-cookie')) headers['set-cookie'] = response.headers.getSetCookie();
      outgoing.writeHead(response.status, headers);
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      outgoing.writeHead(500).end('Preview unavailable');
    }
  });
  server.listen(port, '127.0.0.1', () => process.stdout.write(`Local demo ${origin}/__local-demo\n`));
}

start().catch(error => { console.error(error); process.exitCode = 1; });
