/* ============================================================
 * js/main.js — 3D 陶俑 + 水平椭圆环绕轨道 + 点击展开的对话
 * 交互：空闲自动旋转 / 拖动拨动 / 滚轮微调 / 悬停暂停 / 点卡片进板块
 * ============================================================ */

/* ---------------- 1. 配置区（改这里就够了） ---------------- */
const CONFIG = {
  siteTitle: '垚垚',
  siteSub: '泗水柘沟土陶',

  // 中间的角色形象是登录页同款静态立绘（assets/character/avatar-base.png），
  // 眼睛跟随/眨眼动画见 js/doll-eyes.js
  autoSpeed: 0.13,        // 空闲时每帧自动转多少度（0.13 ≈ 46 秒一圈）
  dragSensitivity: 0.32,  // 鼠标拖动灵敏度：1px = 0.32°
  wheelStrength: 0.02,    // 滚轮强度

  // 五个板块：全部都有真页面了，直接写 href
  items: [
    { title: '商城', desc: '宠物陶器现货与定做，购物袋/结算一站购齐', href: 'pages/shop.html' },
    { title: '定制', desc: '四步定制器：器型/工艺/釉色/纹样位置', href: 'pages/customize.html' },
    { title: '数据库', desc: '纹样档案库，41 条母题可溯源', href: 'pages/database.html' },
    { title: '智能体', desc: '垚垚的知识范围与能力设置', href: 'pages/agent.html' },
    { title: '我的', desc: '订单、收藏、定做方案与收货地址', href: 'pages/account.html' }
  ]
};

/* ---------------- 2. DOM ---------------- */
const stage = document.getElementById('stage');
const orbitEl = document.getElementById('orbit');
const orbitPath = document.getElementById('orbitPath');
const avatar = document.getElementById('avatar');
const log = document.getElementById('chatLog');
const form = document.getElementById('chatForm');
const input = document.getElementById('chatInput');
const chipsEl = document.getElementById('chips');
const sendBtn = form ? form.querySelector('.send') : null;
const statusEl = document.getElementById('chatStatus');
const statusText = document.getElementById('chatStatusText');
const newChatBtn = document.getElementById('newChatBtn');

const chatEl = document.getElementById('chat');
const chatMask = document.getElementById('chatMask');
const launcher = document.getElementById('launcher');
const launcherBtn = document.getElementById('launcherBtn');
const chatClose = document.getElementById('chatClose');

document.getElementById('brandName').textContent = CONFIG.siteTitle;
document.getElementById('brandSub').textContent = CONFIG.siteSub;

/* ---------------- 登录用户：名字 + 退出 ---------------- */
let currentUser = '';
try {
  const u = JSON.parse(sessionStorage.getItem('yaoyao_user') || '{}');
  if (u && u.name) currentUser = String(u.name).slice(0, 12);
} catch (e) { /* 没登录信息就按匿名处理 */ }

const whoMe = document.getElementById('whoMe');
if (whoMe && currentUser) {
  whoMe.textContent = '你好，' + currentUser;
  whoMe.hidden = false;
}

const logoutBtn = document.getElementById('logoutBtn');
if (logoutBtn) {
  logoutBtn.addEventListener('click', () => {
    try { sessionStorage.removeItem('yaoyao_user'); localStorage.removeItem('yaoyao_user'); } catch (e) { /* 忽略 */ }
    location.href = 'index.html';
  });
}

/* ---------------- 3. 状态 ---------------- */
const Y_SHEAR = 0.28;   // 近大远小的“俯视”错位，让环看起来是平躺的椭圆（越大越弯）
const PERSP = 2000;     // 透视强度（越大远近差异越柔和）

let stageW = 0, stageH = 0, radius = 300, stepDeg = 72, cx = 0, cy = 0;
let cardW = 248, cardH = 156;

const state = {
  spin: 0,          // 当前整体旋转角度
  vel: 0,           // 惯性角速度
  autoCur: 0,       // 当前自动速度（缓动到目标值）
  dragging: false,
  moved: false,
  hover: null
};

const cards = CONFIG.items.map((item, index) => {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'card';
  el.dataset.index = String(index);
  el.innerHTML =
    `<span class="card-title">${item.title}</span>` +
    `<span class="card-desc">${item.desc}</span>`;

  el.addEventListener('pointerenter', () => { state.hover = index; });
  el.addEventListener('pointerleave', () => {
    if (state.hover === index) state.hover = null;
  });
  el.addEventListener('focus', () => { state.hover = index; });
  el.addEventListener('blur', () => {
    if (state.hover === index) state.hover = null;
  });
  el.addEventListener('click', () => {
    if (state.moved) return;          // 拖动结束的那一下不算点击
    const target = item.href || 'pages/board.html?k=' + item.k;
    if (target) location.href = target;   // 打开对应板块
  });

  orbitEl.appendChild(el);
  return { index, el, item };
});

/* ---------------- 4. 布局计算 ---------------- */
function layout() {
  const rect = stage.getBoundingClientRect();
  stageW = rect.width;
  stageH = rect.height;
  if (!stageW || !stageH) return;

  const tiny = stageW < 660;              // 封面右列的迷你舞台
  const small = stageW < 900;
  cardW = tiny ? 150 : (small ? 158 : 248);
  cardH = tiny ? 92 : (small ? 108 : 156);

  const gap = tiny ? 14 : (small ? 16 : 32);
  // 前排卡片会被透视放大 ~1.3 倍，按放大后的宽度算需要的周长
  const needed = (CONFIG.items.length * (cardW * 1.3 + gap)) / (2 * Math.PI);

  // 半径：横向尽量撑满页面（环绕空间更大），又不能把卡片甩出屏幕
  radius = Math.min(
    Math.max(needed, stageH * (small ? 0.36 : 0.60)),
    stageW * (tiny ? 0.44 : (small ? 0.42 : 0.47)),
    stageH * 0.74
  );
  radius = Math.max(radius, tiny ? 150 : (small ? 140 : 300));

  stepDeg = 360 / CONFIG.items.length;
  cx = stageW / 2;
  // 整体上移：环心抬高，垚垚和卡片都跟着往上走
  cy = stageH * (small ? 0.54 : 0.50);

  // 关键：把垚垚的脚底（3D 底座面）钉在椭圆环心上，
  // 这样卡片转圈才是真正“围着垚垚转”（CSS 百分比在不同窗口下会错位）
  const avatarH = avatar.offsetHeight;
  if (avatarH) {
    // 3D 相机 fitH=2.72、lookAt y=1.0 时，底座面恒在容器高的 86.8% 处；
    // .avatar 带 translate(-50%,-50%)，补回半高：0.868 - 0.5 = 0.368
    avatar.style.top = (cy - avatarH * 0.368) + 'px';
  }

  for (const c of cards) {
    c.el.style.width = cardW + 'px';
    c.el.style.height = cardH + 'px';
    c.el.classList.toggle('compact', small);
  }

  orbitPath.style.width = radius * 2 + 'px';
  orbitPath.style.height = radius * 2 * Y_SHEAR + 'px';
  orbitPath.style.left = cx + 'px';
  orbitPath.style.top = cy + 'px';

  render();   // 布局变化后立即渲染一次，保证首帧就在轨道上
}

/* ---------------- 5. 渲染 ---------------- */
function render() {
  for (const c of cards) {
    const a = c.index * stepDeg + state.spin;
    const rad = (a * Math.PI) / 180;
    const x = cx + Math.sin(rad) * radius;
    const y = cy + Math.cos(rad) * radius * Y_SHEAR;
    const z = Math.cos(rad) * radius;
    const depth = (z + radius) / (2 * radius);     // 0 = 最远，1 = 最近
    const scale = (PERSP / (PERSP - z)) * (state.hover === c.index ? 1.08 : 1);

    c.el.style.transform =
      `translate(-50%, -50%) translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
    c.el.style.opacity = (0.45 + 0.55 * depth).toFixed(3);
    c.el.style.zIndex = String(420 + Math.round(z * 0.8));
  }
}

/* ---------------- 6. 主循环 ---------------- */
function tick() {
  // 首帧舞台尺寸可能还没就绪（极端情况下 ResizeObserver 还没触发），兜底重算
  if (!stageW || !stageH) layout();

  const targetAuto = state.dragging || state.hover !== null ? 0 : CONFIG.autoSpeed;
  state.autoCur += (targetAuto - state.autoCur) * 0.05;

  if (!state.dragging) {
    if (Math.abs(state.vel) > 0.04) {
      state.spin += state.vel;
      state.vel *= 0.955;
    } else {
      state.vel = 0;
      state.spin += state.autoCur;
    }
  }

  render();
  requestAnimationFrame(tick);
}

/* ---------------- 7. 拖动 / 滚轮 ---------------- */
let pointer = null;

/* 转动感应：只有指针落在环绕卡片或垚垚（图片）上，才轮到「转动」；
   其他任何位置——拖动不抢、滚轮不抢，页面正常往下翻 */
function inOrbitZone(e) {
  const t = e.target;
  if (!t || !t.closest) return false;
  return !!(t.closest('.card') || t.closest('#avatar'));
}

stage.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (!inOrbitZone(e)) return;              // 轨道以外：不抢，让页面正常滚动/选择
  pointer = { x: e.clientX, t: performance.now() };
  state.dragging = true;
  state.moved = false;
  state.vel = 0;
  stage.classList.add('grabbing');
});

window.addEventListener('pointermove', (e) => {
  if (!state.dragging || !pointer) return;

  const dx = e.clientX - pointer.x;
  if (Math.abs(dx) > 3) state.moved = true;

  const dt = Math.max(8, performance.now() - pointer.t);
  const dDeg = dx * CONFIG.dragSensitivity;

  state.spin += dDeg;
  state.vel = Math.max(-38, Math.min(38, dDeg * (16 / dt) * 0.85));

  pointer.x = e.clientX;
  pointer.t = performance.now();
});

function endDrag() {
  if (!state.dragging) return;
  state.dragging = false;
  pointer = null;
  stage.classList.remove('grabbing');
}
window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);
window.addEventListener('blur', endDrag);

stage.addEventListener(
  'wheel',
  (e) => {
    if (!inOrbitZone(e)) return;            // 轨道以外：不 preventDefault，页面正常往下翻
    e.preventDefault();
    const d = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    state.vel = Math.max(-30, Math.min(30, state.vel + d * CONFIG.wheelStrength));
  },
  { passive: false }
);

/* 键盘左右键也能转 */
window.addEventListener('keydown', (e) => {
  if (document.activeElement === input) return;
  if (e.key === 'ArrowLeft') state.vel = -6;
  if (e.key === 'ArrowRight') state.vel = 6;
});

/* ---------------- 8. 对话面板（可选：主页已移除入口，元素存在才启用） ---------------- */

/** 底部状态灯：在线 / 离线 / 忙（元素可能不存在，空安全；独立于面板） */
function setConnStatus(text, mode) {
  if (!statusText || !statusEl) return;
  statusText.textContent = text;
  statusEl.classList.toggle('offline', mode === 'offline');
  statusEl.classList.toggle('busy', mode === 'busy');
}

if (chatEl && launcherBtn) {
let chatOpen = false;
let welcomed = false;

const WELCOME =
  (currentUser ? currentUser + '，你好呀。\n' : '') +
  '我是垚垚，泗水柘沟土陶的向导。\n' +
  '我身边这五个板块——商城、定制、数据库、智能体、我的——按住鼠标能拨着转，点一下就进对应页面（商城里已经能加购物袋下单了）。\n' +
  '点点我还会跟你打招呼。想问泥料、工序、澄泥砚，还是想定一件自己的器物？直接说。';

function openChat(focusInput = true) {
  if (chatOpen) {
    if (focusInput) input.focus();
    return;
  }
  chatOpen = true;
  chatEl.classList.add('open');
  chatEl.setAttribute('aria-hidden', 'false');
  chatMask.classList.add('show');
  launcher.classList.add('is-hidden');
  launcherBtn.setAttribute('aria-expanded', 'true');

  if (!welcomed) {
    welcomed = true;
    setTimeout(() => typeOut(WELCOME), 260);
  }
  if (focusInput) setTimeout(() => input.focus(), 380);
}

function closeChat() {
  if (!chatOpen) return;
  chatOpen = false;
  chatEl.classList.remove('open');
  chatEl.setAttribute('aria-hidden', 'true');
  chatMask.classList.remove('show');
  launcher.classList.remove('is-hidden');
  launcherBtn.setAttribute('aria-expanded', 'false');
  launcherBtn.focus({ preventScroll: true });
}

launcherBtn.addEventListener('click', () => openChat(true));
chatClose.addEventListener('click', closeChat);
chatMask.addEventListener('click', closeChat);

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && chatOpen) closeChat();
});

/* ---------------- 9. 消息渲染 ---------------- */
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function addMessage(who, text) {
  const row = document.createElement('div');
  row.className = 'msg ' + (who === 'me' ? 'me' : 'ai');

  const whoEl = document.createElement('span');
  whoEl.className = 'who';
  if (who === 'me') {
    whoEl.textContent = '我';
  } else {
    whoEl.innerHTML = '<img src="assets/pet/avatar.webp" alt="垚">';
  }

  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text || '';

  row.append(whoEl, bubble);
  log.appendChild(row);
  log.scrollTop = log.scrollHeight;
  return bubble;
}

function showTyping() {
  const row = document.createElement('div');
  row.className = 'msg ai';
  row.innerHTML =
    '<span class="who"><img src="assets/pet/avatar.webp" alt="垚"></span>' +
    '<div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div>';
  log.appendChild(row);
  log.scrollTop = log.scrollHeight;
  return row;
}

/** 逐字显示 */
function typeOut(text) {
  const bubble = addMessage('ai', '');
  if (reduceMotion) {
    bubble.textContent = text;
    log.scrollTop = log.scrollHeight;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let i = 0;
    const timer = setInterval(() => {
      i = Math.min(text.length, i + 2);
      bubble.textContent = text.slice(0, i);
      log.scrollTop = log.scrollHeight;
      if (i >= text.length) {
        clearInterval(timer);
        resolve();
      }
    }, 16);
  });
}

let busy = false;
let modelHint = '';

async function ask(text) {
  if (busy || !text.trim()) return;
  if (!chatOpen) openChat(false);

  busy = true;
  sendBtn.disabled = true;

  addMessage('me', text);

  let typing = showTyping();
  let bubble = null;

  const ensureBubble = () => {
    if (!bubble) {
      if (typing) { typing.remove(); typing = null; }
      bubble = addMessage('ai', '');
    }
    return bubble;
  };

  try {
    const result = await window.SmartAI.ask(text, {
      onToken(t) {
        ensureBubble().textContent += t;
        log.scrollTop = log.scrollHeight;
      },
      onReplace(fullText) {
        ensureBubble().textContent = fullText;
        log.scrollTop = log.scrollHeight;
      }
    });

    const b = ensureBubble();

    if (result.error) {
      b.textContent = (result.text ? result.text + '\n\n' : '') + '⚠️ ' + result.error;
      setConnStatus('后端报错 · 看 server.js 控制台', 'offline');
    } else if (!result.text) {
      b.textContent = '……我没想好怎么回，再说一次？';
    }

    if (result.local) {
      setConnStatus('离线 · 本地知识回复', 'offline');
    } else if (!result.error) {
      setConnStatus('在线 · 垚垚智能体已连接' + (modelHint ? ' · ' + modelHint : ''), 'online');
    }
  } catch (err) {
    ensureBubble().textContent =
      '连不上后台：' + (err && err.message ? err.message : err) +
      '\n请确认是用「启动.bat」（或 node server.js）打开页面的，并在 .env 里填好 DEEPSEEK_API_KEY。';
    setConnStatus('离线 · 本地知识回复', 'offline');
  } finally {
    if (typing) typing.remove();
    busy = false;
    sendBtn.disabled = false;
    input.focus();
  }
}

/* ---------------- 垚垚的动作由立绘模块处理（js/doll-eyes.js） ----------------
   立绘是静态的，只有眼睛跟随/眨眼动画，这里不绑定点击 */

/* 输入框 */
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  input.style.height = 'auto';
  ask(text);
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    form.requestSubmit();
  }
});

input.addEventListener('input', () => {
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 76) + 'px';
});

/* 快捷问题 */
const QUICK = [
  '柘沟土陶特别在哪',
  '澄泥砚是什么',
  '我想定制一只茶杯',
  '五色土有哪几种'
];
QUICK.forEach((q) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.textContent = q;
  b.addEventListener('click', () => ask(q));
  chipsEl.appendChild(b);
});
} /* end 对话面板存在性判断 */

/* ---------------- 10. 启动 ---------------- */
layout();
requestAnimationFrame(tick);

if ('ResizeObserver' in window) {
  new ResizeObserver(() => layout()).observe(stage);
}
window.addEventListener('resize', layout);
window.addEventListener('orientationchange', () => setTimeout(layout, 200));
window.addEventListener('load', layout);

/* ---------------- 11. 智能体连接状态 ---------------- */
(async () => {
  setConnStatus('正在连接智能体…', 'busy');
  const s = await window.SmartAI.probe();
  if (s.online) {
    modelHint = s.model || '';
    setConnStatus('在线 · 垚垚智能体已连接' + (modelHint ? ' · ' + modelHint : ''), 'online');
  } else {
    setConnStatus('离线 · 本地知识回复（配好 .env 即可联网）', 'offline');
  }
})();

/* 新对话：清空会话历史 */
if (newChatBtn) {
  newChatBtn.addEventListener('click', async () => {
    if (busy) return;
    await window.SmartAI.reset();
    log.innerHTML = '';
    typeOut('我们重新开始吧～想问柘沟土陶的哪一面？');
    input.focus();
  });
}
