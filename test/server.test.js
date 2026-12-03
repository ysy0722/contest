'use strict';
/**
 * test/server.test.js — server.js 的端到端测试（零依赖）
 *
 * 用法：npm test（node --test）
 *
 * 思路：测试里把 server.js 当成黑盒，用子进程在测试端口上启动它，
 * 再用 http 请求验证行为。启动时去掉 DEEPSEEK_API_KEY，覆盖
 * “没配 Key 时接口降级为 503、页面不白屏”这条关键逻辑。
 * 需要 Node >= 18.8（用到 node:test 的 before / after）。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { spawn } = require('node:child_process');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PORT = 5199;

let child;

/** 发一个原始 http 请求（不做路径规范化，方便测路径穿越）。 */
function request(pathname, { method = 'GET', body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: PORT,
        path: pathname,
        method,
        headers: body
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(body),
            }
          : {},
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          })
        );
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function waitForServer(timeoutMs = 10000) {
  const start = Date.now();
  for (;;) {
    try {
      const res = await request('/');
      if (res.status === 200) return;
    } catch {
      // 还没起来，继续等
    }
    if (Date.now() - start > timeoutMs) {
      throw new Error('server did not start in time');
    }
    await new Promise((r) => setTimeout(r, 200));
  }
}

test.before(async () => {
  const env = { ...process.env, PORT: String(PORT) };
  env.DEEPSEEK_API_KEY = ''; // 无 Key 模式：/api/* 应返回 503（置空可同时屏蔽本地 .env 文件）
  child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env,
    stdio: 'ignore',
  });
  await waitForServer();
});

test.after(() => {
  if (child && !child.killed) child.kill('SIGTERM');
});

test('GET / 返回登录页 200 + text/html', async () => {
  const res = await request('/');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /text\/html/);
  assert.match(res.body, /<html/i);
});

test('GET /home.html 返回 200', async () => {
  const res = await request('/home.html');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /text\/html/);
});

test('GET /js/main.js 返回 text/javascript', async () => {
  const res = await request('/js/main.js');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /text\/javascript/);
});

test('GET 不存在的页面返回 404', async () => {
  const res = await request('/does-not-exist-12345.html');
  assert.equal(res.status, 404);
});

test('路径穿越被挡住（403），读不到仓库外的文件', async () => {
  const res = await request('/..%2f..%2fpackage.json');
  assert.equal(res.status, 403);
});

test('服务端代码不对外：GET /agent/deepseek.js 返回 404', async () => {
  const res = await request('/agent/deepseek.js');
  assert.equal(res.status, 404);
});

test('密钥文件不对外：GET /.env 返回 404', async () => {
  const res = await request('/.env');
  assert.equal(res.status, 404);
});

test('畸形地址不崩服务：GET /%zz 返回 400，之后 / 仍能正常访问', async () => {
  const bad = await request('/%zz');
  assert.equal(bad.status, 400);
  const ok = await request('/');
  assert.equal(ok.status, 200);
});

test('服务端代码不对外：GET /server.js 和 /package.json 返回 404', async () => {
  assert.equal((await request('/server.js')).status, 404);
  assert.equal((await request('/package.json')).status, 404);
  assert.equal((await request('/test/server.test.js')).status, 404);
});

test('桌宠视频按 video/webm 下发（MIME 回归）', async () => {
  const res = await request('/assets/pet/' + encodeURIComponent('挥手欢迎') + '.webm');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /video\/webm/);
});

test('无 Key 时 GET /api/health 返回 503（降级，不崩）', async () => {
  const res = await request('/api/health');
  assert.equal(res.status, 503);
  const data = JSON.parse(res.body);
  assert.equal(data.ok, false);
  assert.match(data.error, /DEEPSEEK_API_KEY/);
});

test('无 Key 时 POST /api/chat 返回 503', async () => {
  const res = await request('/api/chat', {
    method: 'POST',
    body: JSON.stringify({ message: '你好' }),
  });
  assert.equal(res.status, 503);
});

test('无 Key 时 POST /api/reset 返回 503', async () => {
  const res = await request('/api/reset?session_id=test', { method: 'POST' });
  assert.equal(res.status, 503);
});
