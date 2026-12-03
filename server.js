/**
 * server.js — 页面服务 + 垚垚的 DeepSeek 接口（零依赖，Node 18+）
 *
 * 一个进程搞定两件事：
 *   1) 静态托管这个页面目录（默认 http://localhost:5173）
 *   2) 提供智能体接口，直连 DeepSeek：
 *        GET  /api/health                          → { ok, model, mode }
 *        POST /api/chat    {message, session_id}   → SSE：session / token / error / done
 *        POST /api/reset?session_id=xxx            → { ok }
 *
 * 用法：
 *   node server.js           启动服务（或双击 启动.bat / npm start）
 *   node server.js --open    启动后自动打开浏览器
 *
 * 配置（「页面」目录下的 .env，密钥只在服务端，不下发浏览器）：
 *   DEEPSEEK_API_KEY    你的 DeepSeek Key（必填）
 *   DEEPSEEK_BASE_URL   默认 https://api.deepseek.com/v1
 *   MODEL               默认 deepseek-chat
 *   PORT                页面端口，默认 5173
 *
 * 没配 Key 时：接口返回 503，页面自动降级为本地知识回复，不会白屏。
 */
require('./agent/env');

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');

const { streamChat, hasKey, MODEL } = require('./agent/deepseek');

const PORT = process.env.PORT || 5173;
const ROOT = __dirname;
const SESSION_TTL = 3600 * 1000;   // 会话保留 1 小时
const AUTO_OPEN = process.argv.includes('--open');   // 双击 .bat 时自动开浏览器
const PAGE_URL = 'http://localhost:' + PORT;

/** 用系统默认浏览器打开页面（服务真正就绪后才调用，避免“先开浏览器后开服务”） */
function openBrowser() {
  const cmd =
    process.platform === 'win32' ? 'start "" "' + PAGE_URL + '"' :
    process.platform === 'darwin' ? 'open "' + PAGE_URL + '"' :
    'xdg-open "' + PAGE_URL + '"';
  exec(cmd, (err) => {
    if (err) console.log('  （没能自动打开浏览器，请手动访问 ' + PAGE_URL + '）');
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.gif': 'image/gif',
  '.glb': 'model/gltf-binary',
  '.ico': 'image/x-icon'
};

/* ---------------- 会话（内存，够用；重启即清空） ---------------- */
const sessions = new Map();

function getSession(sid) {
  const now = Date.now();
  for (const [k, v] of sessions) {
    if (now - v.ts > SESSION_TTL) sessions.delete(k);
  }
  let s = sessions.get(sid);
  if (!s) {
    s = { messages: [], mood: 'neutral', ts: now };
    sessions.set(sid, s);
  }
  s.ts = now;
  return s;
}

const sse = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = chunks.length ? Buffer.concat(chunks).toString('utf8') : '';
      try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(JSON.stringify(obj));
}

/* ---------------- 接口实现 ---------------- */

async function handleChat(req, res) {
  const body = await readBody(req);
  const message = String(body.message || '').slice(0, 4000).trim();
  if (!message) return json(res, 400, { error: 'message 不能为空' });

  const sid = String(body.session_id || crypto.randomUUID());
  const session = getSession(sid);
  const history = session.messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content)
    .slice(-20);

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache',
    'X-Accel-Buffering': 'no',
    Connection: 'keep-alive'
  });

  res.write(sse('session', { session_id: sid }));

  let collected = '';
  let mood = 'neutral';

  try {
    for await (const ev of streamChat(message, history)) {
      if (ev.type === 'token') {
        collected += ev.text;
        res.write(sse('token', { text: ev.text }));
      } else if (ev.type === 'emotion') {
        mood = ev.mood || 'neutral';
        res.write(sse('emotion', { mood }));
      }
    }

    session.messages.push({ role: 'user', content: message });
    session.messages.push({ role: 'assistant', content: collected });
    session.mood = mood;
    session.ts = Date.now();

    res.write(sse('done', { text: collected, mood, session_id: sid }));
  } catch (err) {
    res.write(sse('error', { message: String((err && err.message) || err) }));
  }

  res.end();
}

/** 没配 Key 时，/api/* 统一回 503，页面据此降级为本地知识回复 */
function noKey(res) {
  json(res, 503, {
    ok: false,
    error: '未配置 DEEPSEEK_API_KEY',
    hint: '在「页面」目录的 .env 里填上 DEEPSEEK_API_KEY，然后重启服务'
  });
}

/* ---------------- 服务 ---------------- */
const server = http.createServer((req, res) => {
  const fullUrl = req.url || '/';
  let urlPath;
  try {
    urlPath = decodeURIComponent(fullUrl.split('?')[0]);
  } catch {
    // 畸形地址（如 /%zz）解码失败：回 400，别让进程直接挂掉
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('400 Bad Request');
  }

  if (urlPath.startsWith('/api/')) {
    if (!hasKey()) return noKey(res);

    if (urlPath === '/api/health' && req.method === 'GET') {
      return json(res, 200, { ok: true, model: MODEL, mode: 'deepseek' });
    }
    if (urlPath === '/api/chat' && req.method === 'POST') {
      return handleChat(req, res).catch((e) => json(res, 500, { error: String(e.message || e) }));
    }
    if (urlPath === '/api/reset' && req.method === 'POST') {
      const sid = new URL(fullUrl, 'http://x').searchParams.get('session_id');
      if (sid) sessions.delete(sid);
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: 'not found' });
  }

  let filePath = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  // 白名单：只放行网页和公开资源，其他一律 404
  // （.env、server.js、package.json、agent/、test/ 等都不对外）
  const rel = path.relative(ROOT, filePath).replace(/\\/g, '/');
  const topDir = rel.split('/')[0];
  const ext = path.extname(filePath).toLowerCase();
  const allowedExt = ['.html', '.css', '.js', '.json', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.glb', '.ico', '.webm', '.mp4'];
  const allowedDir = topDir === 'css' || topDir === 'js' || topDir === 'pages' || topDir === 'assets';
  const allowedRootHtml = !rel.includes('/') && ext === '.html';
  if ((!allowedDir && !allowedRootHtml) || !allowedExt.includes(ext)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('404 Not Found');
  }

  fs.stat(filePath, (err, stat) => {
    if (!err && stat.isDirectory()) filePath = path.join(filePath, 'index.html');

    fs.readFile(filePath, (e, data) => {
      if (e) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('404 Not Found');
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      res.end(data);
    });
  });
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log('');
    console.log('  端口 ' + PORT + ' 已被占用 —— 多半是之前已经启动过一次了。');
    console.log('  直接打开页面 →  ' + PAGE_URL);
    if (AUTO_OPEN) openBrowser();
    setTimeout(() => process.exit(0), 800);
    return;
  }
  console.error('');
  console.error('  启动失败：' + (err && err.message ? err.message : err));
  process.exit(1);
});

server.listen(PORT, () => {
  console.log('');
  console.log('  垚垚页面已启动 →  ' + PAGE_URL);
  if (hasKey()) {
    console.log('  智能体接口     →  直连 DeepSeek · ' + MODEL);
  } else {
    console.log('  智能体接口     →  未配置 Key（对话降级为本地知识回复）');
    console.log('                     在 .env 里填 DEEPSEEK_API_KEY 后重启即可联网');
  }
  if (AUTO_OPEN) {
    console.log('');
    console.log('  正在打开浏览器…（关掉这个黑窗口就会停止服务）');
    openBrowser();
  }
  console.log('');
});
