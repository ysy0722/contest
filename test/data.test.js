'use strict';
/**
 * test/data.test.js — 商城商品与纹样库数据的完整性测试（零依赖）
 *
 * 用法：npm test（node --test）
 *
 * 注意：js/data/*.js 是浏览器全局变量格式（window.SHOP_DATA /
 * window.ZG_DATA），不能直接 require。这里用 node:vm 在沙箱里执行
 * 这两个纯数据文件，取到 window 上的数据再做断言。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

/** 在沙箱里执行一个浏览器全局变量格式的数据文件，返回 window 上的对象。 */
function loadBrowserData(relPath, globalName) {
  const code = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: relPath });
  return sandbox.window[globalName];
}

test('商城商品：35 件，sku 唯一，关键字段齐全', () => {
  const data = loadBrowserData('js/data/products-data.js', 'SHOP_DATA');

  assert.equal(data.categories.length, 5);
  const categoryCodes = new Set(data.categories.map((c) => c.code));
  assert.equal(categoryCodes.size, 5);

  assert.equal(data.products.length, 35);
  const skus = new Set(data.products.map((p) => p.sku));
  assert.equal(skus.size, 35, '商品 sku 必须唯一');

  for (const p of data.products) {
    assert.ok(p.sku, '商品缺 sku');
    assert.ok(p.name, `商品 ${p.sku} 缺 name`);
    assert.ok(p.category, `商品 ${p.sku} 缺 category`);
    assert.equal(typeof p.price, 'number', `商品 ${p.sku} 的 price 不是数字`);
    assert.ok(p.price > 0, `商品 ${p.sku} 的 price 必须大于 0`);
    assert.equal(typeof p.stock, 'number', `商品 ${p.sku} 的 stock 不是数字`);
    assert.ok(p.stock >= 0, `商品 ${p.sku} 的 stock 不能为负`);
  }
});

test('商城商品：js/data 与 agent/data/products.json 的 sku 一致（同源）', () => {
  const data = loadBrowserData('js/data/products-data.js', 'SHOP_DATA');
  const source = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'agent/data/products.json'), 'utf8')
  );

  assert.equal(source.products.length, 35);
  const fromJs = new Set(data.products.map((p) => p.sku));
  const fromJson = new Set(source.products.map((p) => p.sku));
  assert.deepEqual(
    [...fromJs].sort(),
    [...fromJson].sort(),
    'js/data/products-data.js 与 agent/data/products.json 的商品 sku 不一致，改数据时请两边同步'
  );
});

test('纹样库：41 条母题，id 唯一，字段与图片齐全', () => {
  const motifs = loadBrowserData('js/data/motifs-data.js', 'ZG_DATA');

  assert.equal(motifs.length, 41);
  const ids = new Set(motifs.map((m) => m.id));
  assert.equal(ids.size, 41, '母题 id 必须唯一');

  for (const m of motifs) {
    assert.ok(m.id, '母题缺 id');
    assert.ok(m.name, `母题 ${m.id} 缺 name`);
    assert.ok(m.img, `母题 ${m.id} 缺 img`);
    assert.match(m.img, /^\.\.\/assets\/motifs\/.+\.png$/, `母题 ${m.id} 的 img 路径格式不对`);
    // img 是相对 pages/ 的路径（../assets/...），对应仓库根目录下的 assets/motifs/
    const imgPath = path.join(ROOT, 'assets/motifs', path.basename(m.img));
    assert.ok(
      fs.existsSync(imgPath),
      `母题 ${m.id} 的图片不存在：${m.img}`
    );
  }
});
