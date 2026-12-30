/* Laboratório: o site com um Supabase de mentira no próprio computador (Postgres + PostgREST de verdade, com as regras do banco.sql;
   login, arquivos e funções são imitados aqui). Só dados inventados (semente.sql); a senha de todos é "teste".
   Uso: node testes/lab/lab.js <n 1..9> [pasta do site]   sobe http://localhost:44<n>0 com um banco novo, apagado ao desligar (Ctrl+C).
   LAB_GRANDE=1 traz também uma obra do tamanho da real (semente-grande.sql). LAB_GUARDAR=1 não apaga o banco; LAB_BD=<nome> reabre um que ficou. Precisa do Postgres instalado; o PostgREST vem do postgrest.sh */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync, spawn } = require('child_process');
const n = +process.argv[2], SITE = path.resolve(process.argv[3] || path.join(__dirname, '../..'));
if (!(n >= 1 && n <= 9)) throw Error('n de 1 a 9');
const P = 4400 + n * 10, PG = P + 1, VELHO = process.env.LAB_BD, BD = VELHO || 'lab_' + n + '_' + Date.now().toString(36), SEG = 'segredo-de-teste-com-mais-de-32-letras!!', ARQ = path.join(require('os').tmpdir(), BD), GUARDA = VELHO || process.env.LAB_GUARDAR;
const PGRST = execFileSync('bash', [path.join(__dirname, 'postgrest.sh')], { encoding: 'utf8' }).trim();
const no = (c, a, i) => execFileSync('sudo', ['-u', 'postgres', c, ...a], { input: i, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 1e8 });
const sql = q => no('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', BD], q);
try { no('pg_isready', ['-q']); } catch (e) { execFileSync('sudo', ['service', 'postgresql', 'start']); execFileSync('sleep', ['3']); }
if (!VELHO) {
  no('createdb', [BD]);
  sql(fs.readFileSync(SITE + '/testes/supabase-minimo.sql', 'utf8'));
  sql(fs.readFileSync(SITE + '/banco-instalacao.sql', 'utf8').replace(/^create extension if not exists (pg_net|pg_cron);/gm, ''));
  no('psql', ['-X', '-q', '-1', '-v', 'ON_ERROR_STOP=1', '-d', BD], fs.readFileSync(SITE + '/banco.sql', 'utf8'));
  sql("do $$ begin create role authenticator login noinherit password 'lab'; exception when duplicate_object or unique_violation then null; end $$; grant anon, authenticated, service_role to authenticator;");
  for (const f of ['semente.sql', ...(process.env.LAB_GRANDE ? ['semente-grande.sql'] : [])]) sql(fs.readFileSync(path.join(__dirname, f), 'utf8'));
}
fs.mkdirSync(ARQ, { recursive: true });
const pg = spawn(PGRST, [], { env: { ...process.env, PGRST_DB_URI: `postgres://authenticator:lab@localhost:5432/${BD}`, PGRST_DB_SCHEMAS: 'public,storage', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: SEG, PGRST_SERVER_PORT: String(PG), PGRST_DB_MAX_ROWS: '1000', PGRST_DB_POOL: '6', PGRST_LOG_LEVEL: 'error' }, stdio: process.env.LAB_LOG ? 'inherit' : 'ignore' });
const fim = () => { pg.kill(); if (!GUARDA) { try { no('dropdb', ['--force', BD]); } catch (e) { console.log(e.message); } fs.rmSync(ARQ, { recursive: true, force: true }); } process.exit(); }; process.on('SIGTERM', fim); process.on('SIGINT', fim);
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), assina = o => { const c = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64(o); return c + '.' + crypto.createHmac('sha256', SEG).update(c).digest('base64url'); };
const agora = () => Math.floor(Date.now() / 1000);
const quem = r => { try { return JSON.parse(Buffer.from(r.headers.authorization.split('.')[1], 'base64url')); } catch (e) { return null; } };
const corpo = r => new Promise(ok => { const p = []; r.on('data', d => p.push(d)); r.on('end', () => ok(Buffer.concat(p))); });
const J = (s, c, o) => { s.writeHead(c, { 'content-type': 'application/json' }); s.end(JSON.stringify(o)); };
const usuario = e => { const l = sql(`select id from auth.users where lower(email) = lower($q$${e}$q$)`).trim(); return l && { id: l, email: e.toLowerCase(), aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }; };
const sessao = u => ({ access_token: assina({ sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated', exp: agora() + 36000 }), token_type: 'bearer', expires_in: 36000, expires_at: agora() + 36000, refresh_token: 'r-' + u.email, user: u });
const obj = (m, q, tok, b) => fetch(`http://localhost:${PG}/objects${q}`, { method: m, headers: { authorization: tok || '', 'content-type': 'application/json', 'accept-profile': 'storage', 'content-profile': 'storage', prefer: 'return=representation' }, body: b && JSON.stringify(b) });
const arq = (b, c) => path.join(ARQ, crypto.createHash('sha1').update(b + '/' + c).digest('hex'));
const RLS = { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' };
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const CONFIG = `window.MAPA_CONFIG = { supabaseUrl: 'http://localhost:${P}', supabaseAnonKey: '${assina({ role: 'anon', exp: 4e9 })}', titulo: 'Laboratório', permitirCadastro: false, bucket: 'arquivos', vapidPublica: '' };`;

async function arquivos(r, s, u, c, tok) {
  let k = c.slice('/storage/v1/object'.length + 1);
  if (k === 'copy') { const b = JSON.parse(await corpo(r)), x = await obj('POST', '', tok, { bucket_id: b.bucketId, name: b.destinationKey }); if (!x.ok) return J(s, 403, RLS); fs.copyFileSync(arq(b.bucketId, b.sourceKey), arq(b.bucketId, b.destinationKey)); return J(s, 200, { Key: b.destinationKey }); }
  if (k.startsWith('list/')) { const b = JSON.parse(await corpo(r)), px = b.prefix ? b.prefix.replace(/\/*$/, '/') : '', x = await (await obj('GET', '?bucket_id=eq.' + k.slice(5) + '&name=like.' + encodeURIComponent(px + '*'), tok)).json(), v = new Map();
    for (const o of x) { const t = o.name.slice(px.length), i = t.indexOf('/'); v.set(i < 0 ? t : t.slice(0, i), i < 0 ? { name: t, id: o.id, metadata: o.metadata, created_at: o.created_at } : { name: t.slice(0, i), id: null }); } return J(s, 200, [...v.values()]); }
  if (k.startsWith('sign/') && r.method === 'POST') { await corpo(r); return J(s, 200, { signedURL: '/object/' + k + '?token=' + encodeURIComponent((tok || '').slice(7)) }); }
  k = k.replace(/^(authenticated|public|sign|info)\//, ''); const i = k.indexOf('/'), bk = i < 0 ? k : k.slice(0, i), nm = i < 0 ? '' : k.slice(i + 1), tk = u.searchParams.get('token') ? 'Bearer ' + u.searchParams.get('token') : tok;
  if (r.method === 'DELETE') { const b = JSON.parse(await corpo(r) || '{}'), out = []; for (const p of b.prefixes || [nm]) { const x = await (await obj('DELETE', '?bucket_id=eq.' + bk + '&name=eq.' + encodeURIComponent(p), tok)).json(); if (x.length) out.push(x[0]); } return J(s, 200, out); }   // só a linha no banco de teste
  if (r.method === 'GET') { const x = await (await obj('GET', '?bucket_id=eq.' + bk + '&name=eq.' + encodeURIComponent(nm), tk)).json(); if (!x.length || !fs.existsSync(arq(bk, nm))) return J(s, 400, { statusCode: '404', error: 'not_found', message: 'Object not found' }); s.writeHead(200, { 'content-type': (x[0].metadata || {}).mimetype || 'application/octet-stream' }); return s.end(fs.readFileSync(arq(bk, nm))); }
  let b = await corpo(r), mt = r.headers['content-type'] || ''; if (/multipart/.test(mt)) { const f = await new Response(b, { headers: { 'content-type': mt } }).formData(); for (const v of f.values()) if (typeof v !== 'string') { b = Buffer.from(await v.arrayBuffer()); mt = v.type; } }
  const x = await obj('POST', '', tok, { bucket_id: bk, name: nm, metadata: { size: b.length, mimetype: mt } }); if (!x.ok) return J(s, 403, RLS);
  fs.writeFileSync(arq(bk, nm), b); return J(s, 200, { Id: 'x', Key: k, path: nm });
}
http.createServer(async (r, s) => {
  try {
    const u = new URL(r.url, 'http://x'), c = decodeURIComponent(u.pathname), tok = r.headers.authorization;
    if (c.startsWith('/rest/v1/')) { const h = { ...r.headers }; for (const k of ['host', 'connection', 'content-length', 'transfer-encoding']) h[k] = undefined; const b = await corpo(r);
      const x = await fetch(`http://localhost:${PG}${r.url.slice(8)}`, { method: r.method, headers: Object.fromEntries(Object.entries(h).filter(e => e[1] !== undefined)), body: /GET|HEAD/.test(r.method) ? undefined : b });
      s.writeHead(x.status, Object.fromEntries([...x.headers].filter(([k]) => !/^(content-encoding|transfer-encoding|content-length|connection)$/.test(k)))); return s.end(Buffer.from(await x.arrayBuffer())); }
    if (c === '/auth/v1/token') { const b = JSON.parse(await corpo(r) || '{}'), x = usuario(b.email || String(b.refresh_token || '').slice(2)); return x && (b.refresh_token || b.password === 'teste') ? J(s, 200, sessao(x)) : J(s, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials' }); }
    if (c === '/auth/v1/user') { const q = quem(r), x = q && usuario(q.email); return x ? J(s, 200, x) : J(s, 401, { msg: 'sem sessão' }); }
    if (c.startsWith('/auth/v1/')) return J(s, 200, {});
    if (c.startsWith('/functions/v1/')) { fs.appendFileSync(path.join(ARQ, '_funcoes.log'), c + ' ' + (await corpo(r)).toString().slice(0, 2000) + '\n'); return J(s, 200, { ok: true, backups: [{ nome: '2026-12-27.json', tamanho: 4200000 }], arquivos: [] }); }   // as funções do servidor não rodam aqui: só registra o pedido
    if (c.startsWith('/storage/v1/object')) return await arquivos(r, s, u, c, tok);
    if (c.startsWith('/realtime/')) { s.writeHead(404); return s.end(); }
    if (c === '/config.js') { s.writeHead(200, { 'content-type': T['.js'], 'cache-control': 'no-cache' }); return s.end(CONFIG); }
    const f = path.join(SITE, c === '/' ? '/index.html' : c); if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { const n = path.join(SITE, '404.html'); s.writeHead(404, { 'content-type': 'text/html' }); return s.end(fs.existsSync(n) ? fs.readFileSync(n) : '404'); }   // como o GitHub Pages
    s.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }); s.end(fs.readFileSync(f));
  } catch (e) { console.log('ERRO', r.method, r.url, e.message); if (!s.headersSent) s.writeHead(500); s.end(); }
}).on('error', e => { console.log(e.message); fim(); }).listen(P, () => console.log('pronto: http://localhost:' + P + '  site: ' + SITE + '  banco: ' + BD));
