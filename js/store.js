/* ============================================================
 * js/store.js — 商城共享数据层（localStorage 版）
 *
 * 移植自「垚·陶」(pp-main) 的 stores/cart.js、orders.js、
 * favorites.js、designs.js 与 utils/storage.js。
 * 全站共用：商城 / 商品详情 / 购物袋 / 结算 / 支付结果 /
 * 定制器 / 个人中心。以后接真后端时，只换这里的读写即可。
 *
 * 用法：
 *   <script src="../js/store.js"></script>
 *   <script src="../js/data/products-data.js"></script>
 *   const cart = YaoStore.cart;
 *   cart.add({ sku:'ZG-SB-01', name:'...', price:268, qty:1, spec:'...' });
 *   YaoStore.refreshBadges();
 * ============================================================ */
'use strict';

window.YaoStore = (function () {
  const PREFIX = 'yao:';

  /* ---------------- 基础工具 ---------------- */
  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      if (raw === null) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      console.warn('[store] 读取失败', key, e);
      return fallback;
    }
  }
  function save(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch (e) {
      console.warn('[store] 写入失败', key, e);
    }
  }
  /** 生成可读编号，例如 O20261126-8F3A */
  function makeCode(prefix) {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const stamp = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
    const rand = Math.random().toString(16).slice(2, 6).toUpperCase();
    return prefix + stamp + '-' + rand;
  }
  /** 金额显示：168 → ¥168.00 */
  function money(n) {
    return '¥' + ((Number(n) || 0).toFixed(2));
  }
  function time(iso) {
    const d = new Date(iso);
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
      ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* ---------------- 购物袋 ---------------- */
  const cart = {
    _items: load('cart', []),
    _flush() { save('cart', this._items); refreshBadges(); },
    all() { return this._items; },
    count() { return this._items.reduce((s, i) => s + i.qty, 0); },
    amount() { return this._items.reduce((s, i) => s + i.price * i.qty, 0); },
    isEmpty() { return this._items.length === 0; },
    /** 同商品 + 同规格 + 同定制配置 → 合并数量 */
    add(item) {
      const sig = JSON.stringify(item.custom || null);
      const same = this._items.find((i) =>
        i.sku === item.sku && i.spec === item.spec &&
        JSON.stringify(i.custom || null) === sig
      );
      if (same) { same.qty += item.qty || 1; this._flush(); return same; }
      const row = Object.assign({ qty: 1 }, item, {
        key: item.key || (item.sku + '-' + Date.now() + '-' + Math.random().toString(16).slice(2, 6))
      });
      this._items.push(row);
      this._flush();
      return row;
    },
    setQty(key, qty) {
      const row = this._items.find((i) => i.key === key);
      if (!row) return;
      row.qty = Math.max(1, Math.min(99, Number(qty) || 1));
      this._flush();
    },
    remove(key) {
      this._items = this._items.filter((i) => i.key !== key);
      this._flush();
    },
    clear() { this._items = []; this._flush(); }
  };

  /* ---------------- 订单 ---------------- */
  const orders = {
    _list: load('orders', []),
    _flush() { save('orders', this._list); },
    all() { return this._list; },
    create(opts) {
      const order = {
        code: makeCode('O'),
        createdAt: new Date().toISOString(),
        status: '待支付',
        items: JSON.parse(JSON.stringify(opts.items || [])),
        amount: opts.amount || 0,
        freight: opts.freight || 0,
        address: JSON.parse(JSON.stringify(opts.address || {})),
        payMethod: opts.payMethod || '模拟支付',
        paidAt: null,
        shippedAt: null,
        tracking: ''
      };
      this._list.unshift(order);
      this._flush();
      return order;
    },
    find(code) { return this._list.find((o) => o.code === code); },
    pay(code) {
      const o = this.find(code);
      if (!o) return;
      o.status = '已支付';
      o.paidAt = new Date().toISOString();
      this._flush();
    },
    cancel(code) {
      const o = this.find(code);
      if (!o) return;
      o.status = '已取消';
      this._flush();
    },
    ship(code) {
      const o = this.find(code);
      if (!o) return;
      o.status = '已发货';
      o.shippedAt = new Date().toISOString();
      o.tracking = 'SF' + String(Date.now()).slice(-10);
      this._flush();
    },
    confirm(code) {
      const o = this.find(code);
      if (!o) return;
      o.status = '已完成';
      this._flush();
    }
  };

  /* ---------------- 收藏（商品 / 纹样分开存） ---------------- */
  const fav = {
    _data: load('fav', { products: [], patterns: [] }),
    _flush() { save('fav', this._data); },
    products() { return this._data.products; },
    patterns() { return this._data.patterns; },
    hasProduct(sku) { return this._data.products.includes(sku); },
    hasPattern(id) { return this._data.patterns.includes(id); },
    count() { return this._data.products.length + this._data.patterns.length; },
    toggleProduct(sku) {
      const arr = this._data.products;
      const i = arr.indexOf(sku);
      if (i >= 0) arr.splice(i, 1); else arr.push(sku);
      this._flush();
      return this.hasProduct(sku);
    },
    togglePattern(id) {
      const arr = this._data.patterns;
      const i = arr.indexOf(id);
      if (i >= 0) arr.splice(i, 1); else arr.push(id);
      this._flush();
      return this.hasPattern(id);
    }
  };

  /* ---------------- 我的定做 ---------------- */
  const designs = {
    _list: load('designs', []),
    _flush() { save('designs', this._list); },
    all() { return this._list; },
    save(config) {
      const row = Object.assign(
        { id: makeCode('D'), createdAt: new Date().toISOString() },
        JSON.parse(JSON.stringify(config))
      );
      this._list.unshift(row);
      this._flush();
      return row;
    },
    remove(id) {
      this._list = this._list.filter((d) => d.id !== id);
      this._flush();
    },
    find(id) { return this._list.find((d) => d.id === id); }
  };

  /* ---------------- 收货地址 ---------------- */
  const addr = {
    _list: load('addr-list', []),
    _flush() { save('addr-list', this._list); },
    all() { return this._list; },
    def() { return this._list.find((a) => a.isDefault) || this._list[0] || null; },
    add(one) {
      const row = Object.assign({ id: makeCode('A') }, one);
      if (row.isDefault) this._list.forEach((a) => { a.isDefault = false; });
      if (this._list.length === 0) row.isDefault = true;
      this._list.push(row);
      this._flush();
      return row;
    },
    update(id, one) {
      const row = this._list.find((a) => a.id === id);
      if (!row) return;
      Object.assign(row, one);
      if (row.isDefault) this._list.forEach((a) => { if (a.id !== id) a.isDefault = false; });
      this._flush();
    },
    remove(id) {
      this._list = this._list.filter((a) => a.id !== id);
      if (this._list.length && !this._list.some((a) => a.isDefault)) this._list[0].isDefault = true;
      this._flush();
    }
  };

  /* ---------------- 页头购物袋角标 ---------------- */
  function refreshBadges() {
    document.querySelectorAll('.cart-count').forEach((el) => {
      el.textContent = cart.count();
    });
  }

  return { load, save, makeCode, money, time, cart, orders, fav, designs, addr, refreshBadges };
})();
