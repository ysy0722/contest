/**
 * js/yaoyao-pet.js — 垚垚小智能体组件（2D 透明视频桌宠版）
 *
 * 形象来源：桌宠网页版的 7 段透明 webm 动作视频（assets/pet/），
 * 拖拽/抛掷/落地 Q 弹物理参考 dsh-pet 实现。
 *
 * 两种模式：
 *   YaoYaoPet.widget()  页面右下角的小垚垚：可拖拽/抛掷/重力弹跳、双击打开
 *                       对话框、单击做小动作、闲置说话做动作；右键菜单
 *                       （问问题 / 进智能体页 / 做个动作 / 放回右下角）；
 *                       提问时垚垚呈思考状态（走 /api/chat → DeepSeek，
 *                       需先引入 js/ai.js）。
 *   YaoYaoPet.stage(el) 大号展示模式（智能体页用）：垚垚站在指定容器里，
 *                       点她做动作。
 *
 * 依赖：js/ai.js（widget 模式的对话）。不再依赖 three / importmap。
 */

const PET_DIR = new URL('../assets/pet/', import.meta.url).href;
const AGENT_PAGE = new URL('../pages/agent.html', import.meta.url).href;

/* ---------------- 动作库 ---------------- */
const ACT = {
  heart: '双手比心',
  sway:  '哼歌摇摆',
  pack:  '打包发货',
  hello: '挥手欢迎',
  hesitate: '犹豫纠结',
  cheer: '购买成功-欢呼',
  success: '购买成功'
};
const LOOP_IDLE = ACT.sway;
const ACT_POOL = [ACT.heart, ACT.hello, ACT.hesitate, ACT.cheer, ACT.sway];

/* 垚垚头像（avatar.webp），按本模块位置推算站点根路径，任何深度的页面都能用 */
const AVATAR_URL = new URL('../assets/pet/avatar.webp', import.meta.url).href;

/* 垚垚情绪 → 表情动作（回答末尾的 <emo:xxx> 剥出来的情绪） */
const EMOTION_ACT = {
  happy: ACT.heart,
  shy: ACT.heart,
  surprised: ACT.cheer,
  thinking: ACT.hesitate,
  sad: ACT.hesitate,
  angry: ACT.hesitate
};

/* ---- 人物在视频画面中的实测包围盒（1280x720，7 段动作取并集）---- */
const VIDEO_AR = 16 / 9;
const P_TOP = 0.123;      // 头顶
const P_BOTTOM = 0.926;   // 脚底
const P_CX = 0.492;       // 水平中心
const P_W = 0.381;        // 最宽 / 视频宽
const P_RATIO = P_BOTTOM - P_TOP;
const HIT_PAD = 1.04;

/* ---------------- 通用工具 ---------------- */
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const LINES = [
  '烧陶的火要到 1100 度呢，比夏天还热！',
  '柘沟的五色土，红白黄绿黑，各有各的脾气。',
  '澄泥砚磨一磨，写字特别顺滑哦。',
  '一只缸要晾半个月才能进窑，急不得的。',
  '你好呀！想听土陶的故事就问我～',
  '随便逛，我不催你～'
];
const CLICK_LINES = ['哎？', '在的在的～', '想问点什么？', '小心，别把我碰倒啦', '摸我头也不打折哦'];

const POS_KEY = 'yy-pet-pos-v1';
const H_KEY = 'yy-pet-h-v1';

/* ============================================================
   样式（只注入一次）
   ============================================================ */
function injectStyle() {
  if (document.getElementById('yy-pet-style')) return;
  const s = document.createElement('style');
  s.id = 'yy-pet-style';
  s.textContent = `
.yy-pet-root{position:fixed;left:0;top:0;width:0;height:0;z-index:900;pointer-events:none}
.yy-pet-wrap{position:fixed;left:0;top:0;pointer-events:none;user-select:none;
  -webkit-user-select:none;will-change:transform}
.yy-pet-clip{position:absolute;left:0;top:0;overflow:hidden;pointer-events:none;
  transform-origin:50% 100%;will-change:transform}
.yy-pet-clip video{position:absolute;pointer-events:auto;cursor:grab;outline:none;
  background:transparent;touch-action:none;-webkit-tap-highlight-color:transparent;object-fit:fill}
.yy-pet-wrap.dragging .yy-pet-clip video{cursor:grabbing}

.yy-pet-bubble{position:absolute;right:0;bottom:calc(100% + 9px);max-width:230px;
  background:#fff9ee;color:#5c4632;border:1.5px solid rgba(163,118,61,.4);border-radius:14px;
  padding:8px 12px;font-size:13px;line-height:1.55;box-shadow:0 8px 22px rgba(90,60,30,.16);
  opacity:0;transform:translateY(5px) scale(.95);transform-origin:100% 100%;
  transition:opacity .18s ease,transform .18s ease;pointer-events:none;
  white-space:normal;word-break:break-word}
.yy-pet-bubble.on{opacity:1;transform:translateY(0) scale(1)}
.yy-pet-bubble::after{content:'';position:absolute;right:18px;top:100%;width:0;height:0;
  border:7px solid transparent;border-top-color:#fff9ee;margin-top:-1px}

.yy-pet-menu{position:fixed;z-index:901;background:#fff9ee;border:1.5px solid rgba(163,118,61,.4);
  border-radius:10px;padding:5px;box-shadow:0 6px 18px rgba(90,60,30,.18);
  min-width:132px;display:none}
.yy-pet-menu.on{display:block}
.yy-pet-menu button{display:block;width:100%;text-align:left;border:0;background:none;
  padding:7px 12px;font-size:13px;color:#5c4632;border-radius:7px;cursor:pointer;font-family:inherit}
.yy-pet-menu button:hover{background:rgba(217,139,76,.14)}

.yy-pet-chat{position:fixed;z-index:901;width:340px;height:460px;
  background:rgba(255,249,238,.88);
  -webkit-backdrop-filter:blur(18px) saturate(1.05);backdrop-filter:blur(18px) saturate(1.05);
  border:1px solid rgba(163,118,61,.26);border-radius:16px;
  box-shadow:0 14px 38px rgba(90,60,30,.16),0 2px 8px rgba(90,60,30,.08);
  display:none;flex-direction:column;
  overflow:hidden}
.yy-pet-chat.on{display:flex}
.yy-pet-chat-head{display:flex;align-items:center;justify-content:space-between;
  padding:9px 12px;background:linear-gradient(135deg,#e9a05e,#d98b4c);color:#fff8ec;
  font-size:13px;font-weight:600;letter-spacing:.04em}
.yy-pet-chat-head button{border:0;background:rgba(255,255,255,.25);color:#fff;
  width:22px;height:22px;border-radius:6px;cursor:pointer;font-size:13px;line-height:1}
.yy-pet-chat-head .hh{display:flex;align-items:center;gap:7px}
.yy-pet-chat-head .hh-av{width:22px;height:22px;border-radius:50%;object-fit:cover;object-position:50% 17%;
  border:1.5px solid rgba(255,255,255,.75);background:#fff8ec;display:block}
.yy-pet-chat-log{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;
  gap:9px;font-size:14px;line-height:1.6}
.yy-pet-chat-msg{max-width:88%;padding:7px 10px;border-radius:11px;white-space:pre-wrap;
  word-break:break-word}
.yy-pet-chat-msg.me{align-self:flex-end;background:rgba(233,160,94,.94);color:#fff8ec;
  border-bottom-right-radius:3px}
.yy-pet-chat-msg.ai{align-self:flex-start;background:rgba(246,234,216,.92);color:#5c4632;
  border-bottom-left-radius:3px}
.yy-pet-chat-form{display:flex;gap:6px;padding:9px;border-top:1px solid rgba(163,118,61,.25)}
.yy-pet-chat-form input{flex:1;border:1.5px solid rgba(163,118,61,.35);border-radius:9px;
  padding:8px 11px;font-size:14px;color:#5c4632;background:#fffdf7;outline:none}
.yy-pet-chat-form input:focus{border-color:#d98b4c}
.yy-pet-chat-form button{border:0;border-radius:9px;padding:0 14px;cursor:pointer;
  background:#d98b4c;color:#fff8ec;font-size:13px}
.yy-pet-chat-form button:disabled{opacity:.55;cursor:default}

@media (prefers-reduced-motion: reduce){
  .yy-pet-bubble,.yy-pet-bubble.on{transition:none}
}

/* 智能体页大舞台 */
.yy-stage{position:relative;width:100%;height:100%}
.yy-stage video{position:absolute;cursor:pointer;outline:none;background:transparent;
  -webkit-tap-highlight-color:transparent;object-fit:fill}
`;
  document.head.appendChild(s);
}

function makeVideo() {
  const v = document.createElement('video');
  v.muted = true;
  v.autoplay = true;
  v.setAttribute('playsinline', '');
  v.setAttribute('muted', '');
  return v;
}

function actUrl(name) {
  return PET_DIR + encodeURIComponent(name) + '.webm';
}

/* 通用播放器：oneShot 播完自动回循环 */
function createPlayer(video) {
  let loopName = LOOP_IDLE;
  let errCount = 0;
  let errSrc = '';
  function play(name, oneShot) {
    if (!oneShot) {
      loopName = name || LOOP_IDLE;
      video.loop = true;
      video.onended = null;
    } else {
      video.loop = false;
      video.onended = () => play(loopName);
    }
    video.onerror = () => {
      // 同一个视频连续 3 次播失败（缺失/损坏）：停下来，别死循环重试
      const src = video.currentSrc || actUrl(name);
      if (src === errSrc) errCount += 1;
      else { errSrc = src; errCount = 1; }
      if (errCount >= 3) { video.onerror = null; return; }
      play(loopName);
    };
    video.src = actUrl(name);
    const p = video.play();
    if (p && p.catch) p.catch(() => {});
  }
  return { play };
}

/* ============================================================
   widget 模式：右下角小垚垚（视频物理桌宠 + 菜单 + 小窗对话）
   ============================================================ */
function mountWidget(opts = {}) {
  injectStyle();

  const root = document.createElement('div');
  root.className = 'yy-pet-root';
  document.body.appendChild(root);

  const wrap = document.createElement('div');
  wrap.className = 'yy-pet-wrap';
  const clip = document.createElement('div');
  clip.className = 'yy-pet-clip';
  const video = makeVideo();
  clip.appendChild(video);
  wrap.appendChild(clip);
  root.appendChild(wrap);

  const player = createPlayer(video);

  /* ---------- 气泡 ---------- */
  const bubble = document.createElement('div');
  bubble.className = 'yy-pet-bubble';
  wrap.appendChild(bubble);
  let sayTimer = null;
  function say(text, ms = 3200) {
    if (!text) return;
    bubble.textContent = text;
    bubble.classList.add('on');
    clearTimeout(sayTimer);
    sayTimer = setTimeout(() => bubble.classList.remove('on'), ms);
  }

  /* ---------- 尺寸与位置 ---------- */
  const CFG = { height: 250, right: 20, left: 20, bottomGap: 12 };
  let boxW = 220, boxH = 250;
  let inited = false;

  try { CFG.height = parseInt(localStorage.getItem(H_KEY) || '0', 10) || CFG.height; } catch (e) {}

  function maxX() { return Math.max(0, window.innerWidth - boxW); }
  function maxY() { return Math.max(0, window.innerHeight - boxH); }

  function setSize(personHeight) {
    const h = clamp(Math.round(Number(personHeight) || CFG.height), 120, 700);
    CFG.height = h;
    const videoH = h / P_RATIO;
    const videoW = videoH * VIDEO_AR;
    boxW = Math.round(videoW * P_W * HIT_PAD);
    boxH = h;
    wrap.style.width = boxW + 'px';
    wrap.style.height = boxH + 'px';
    clip.style.width = boxW + 'px';
    clip.style.height = boxH + 'px';
    video.style.width = Math.round(videoW) + 'px';
    video.style.height = Math.round(videoH) + 'px';
    video.style.left = Math.round(boxW / 2 - P_CX * videoW) + 'px';
    video.style.top = Math.round(-P_TOP * videoH) + 'px';
    bubble.style.fontSize = Math.round(clamp(h * 0.046, 12, 17)) + 'px';
    bubble.style.maxWidth = Math.round(clamp(h * 0.9, 180, 260)) + 'px';
    try { localStorage.setItem(H_KEY, String(h)); } catch (e) {}
    if (!inited) { inited = true; homePos(); }
    else { W.x = clamp(W.x, 0, maxX()); W.y = clamp(W.y, 0, maxY()); render(); }
    return h;
  }

  /* ---------- 视口物理（过阻尼弹簧跟手 / 抛掷 / 重力 / Q 弹） ---------- */
  const P = {
    gravity: 1400, restitution: 0.78, friction: 2.5,
    springK: 200, springC: 30, deadZone: 500, maxThrow: 3600, throwGain: 0.8, squash: true
  };
  const W = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, dragging: false };
  const SQUASH = { t: -1, dur: 0.22, amount: 1 };
  let trail = [];
  let rafId = 0, lastT = 0;

  function homePos() {
    if (opts.corner === 'bottom-left') {
      /* 某些页面（如定制器）右侧被表单占用，出生点改放左下角 */
      W.x = CFG.left;
    } else {
      W.x = window.innerWidth - CFG.right - boxW;
    }
    W.y = window.innerHeight - CFG.bottomGap - boxH;
    W.x = clamp(W.x, 0, maxX()); W.y = clamp(W.y, 0, maxY());
    W.vx = 0; W.vy = 0;
    render();
  }
  function savePos() {
    try { localStorage.setItem(POS_KEY, JSON.stringify({ x: W.x, y: W.y })); } catch (e) {}
  }
  function resetPos() {
    try { localStorage.removeItem(POS_KEY); } catch (e) {}
    homePos();
  }

  function render() {
    let sy = 1;
    if (SQUASH.t >= 0) sy = squashScaleY(SQUASH.t / SQUASH.dur, SQUASH.amount);
    const sx = 1 + (1 - sy) * 0.7;
    wrap.style.transform = 'translate3d(' + W.x.toFixed(1) + 'px,' + W.y.toFixed(1) + 'px,0)';
    clip.style.transform = (sy === 1) ? '' : 'scale(' + sx.toFixed(3) + ',' + sy.toFixed(3) + ')';
  }

  /* Q 弹曲线：下压段 ease-in，回弹段 easeOutBack（带约 4% 过冲） */
  function squashScaleY(u, amount) {
    if (u < 0.45) {
      const p = u / 0.45;
      return 1 - (1 - amount) * p * p;
    }
    const q = (u - 0.45) / 0.55;
    const c1 = 1.70158, c3 = c1 + 1;
    const f = 1 + c3 * Math.pow(q - 1, 3) + c1 * Math.pow(q - 1, 2);
    return Math.min(1.12, amount + (1 - amount) * Math.max(f, 0));
  }

  function startSquash(impact) {
    const t = clamp((Math.abs(impact) - 300) / (1500 - 300), 0, 1);
    SQUASH.amount = 1 - t * (1 - 0.55);
    SQUASH.t = 0;
  }

  function softClamp(spd) {
    return spd <= 0 ? 0 : P.maxThrow * (1 - Math.exp(-spd / P.maxThrow));
  }
  function estimateThrow() {
    const t = performance.now();
    const win = trail.filter((s) => t - s.t <= 150);
    if (win.length < 2) return null;
    const a = win[0], b = win[win.length - 1];
    const span = b.t - a.t;
    if (span < 20) return null;
    const vx = (b.x - a.x) / span * 1000;
    const vy = (b.y - a.y) / span * 1000;
    const spd = Math.sqrt(vx * vx + vy * vy);
    if (spd < P.deadZone) return null;
    const k = softClamp(spd) / spd * P.throwGain;
    return { vx: vx * k, vy: vy * k };
  }

  function needFrame() {
    if (W.dragging) return true;
    if (SQUASH.t >= 0) return true;
    if (Math.abs(W.vx) > 0.6 || Math.abs(W.vy) > 0.6) return true;
    if (W.y < maxY() - 0.5) return true;
    return false;
  }

  function frame(now) {
    rafId = 0;
    let dt = (now - lastT) / 1000;
    lastT = now;
    if (!(dt > 0)) dt = 0.016;
    dt = Math.min(0.05, dt);

    step(dt);
    render();
    if (needFrame()) rafId = requestAnimationFrame(frame);
  }
  function wake() {
    if (rafId) return;
    lastT = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function step(dt) {
    if (W.dragging) {
      W.vx += ((W.tx - W.x) * P.springK - W.vx * P.springC) * dt;
      W.vy += ((W.ty - W.y) * P.springK - W.vy * P.springC) * dt;
      W.x += W.vx * dt; W.y += W.vy * dt;
      if (W.x < 0) { W.x = 0; if (W.vx < 0) W.vx = 0; }
      if (W.x > maxX()) { W.x = maxX(); if (W.vx > 0) W.vx = 0; }
      if (W.y < 0) { W.y = 0; if (W.vy < 0) W.vy = 0; }
      if (W.y > maxY()) { W.y = maxY(); if (W.vy > 0) W.vy = 0; }
    } else {
      W.vy += P.gravity * dt;
      W.x += W.vx * dt; W.y += W.vy * dt;

      if (W.x < 0) { W.x = 0; if (W.vx < 0) W.vx = -W.vx * P.restitution; }
      else if (W.x > maxX()) { W.x = maxX(); if (W.vx > 0) W.vx = -W.vx * P.restitution; }
      if (W.y < 0) { W.y = 0; if (W.vy < 0) W.vy = -W.vy * P.restitution; }
      else if (W.y > maxY()) {
        W.y = maxY();
        if (W.vy > 0) {
          const impact = W.vy;
          W.vy = -W.vy * P.restitution;
          if (Math.abs(W.vy) < 90) W.vy = 0;
          if (P.squash && impact > 300) startSquash(impact);
        }
      }
      if (W.y >= maxY() - 0.5) {
        W.vx *= Math.exp(-P.friction * dt);
        if (Math.abs(W.vx) < 6) W.vx = 0;
      }
    }
    if (SQUASH.t >= 0) {
      SQUASH.t += dt;
      if (SQUASH.t > SQUASH.dur) SQUASH.t = -1;
    }
  }

  /* ---------- 指针交互：拖拽 / 单击开小窗 / 双击跳 ---------- */
  let clickTimer = null, lastClickT = 0, suppressClick = false;

  video.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    video._offX = e.clientX - W.x;
    video._offY = e.clientY - W.y;
    W.tx = W.x; W.ty = W.y;
    W.dragging = true;
    trail = [{ t: performance.now(), x: W.tx, y: W.ty }];
    wrap.classList.add('dragging');
    document.body.style.userSelect = 'none';
    try { video.setPointerCapture(e.pointerId); } catch (err) {}
    hideMenu();
    wake();
  });

  video.addEventListener('pointermove', (e) => {
    if (!W.dragging) return;
    W.tx = clamp(e.clientX - (video._offX ?? 0), 0, maxX());
    W.ty = clamp(e.clientY - (video._offY ?? 0), 0, maxY());
    trail.push({ t: performance.now(), x: W.tx, y: W.ty });
    while (trail.length > 2 && performance.now() - trail[0].t > 300) trail.shift();
    wake();
  });

  function endDrag() {
    if (!W.dragging) return;
    W.dragging = false;
    wrap.classList.remove('dragging');
    document.body.style.userSelect = '';
    const v = estimateThrow();
    if (v) { W.vx = v.vx; W.vy = v.vy; } else { W.vx = 0; W.vy = 0; }
    savePos();
    wake();
  }
  video.addEventListener('pointerup', () => {
    const wasDragging = W.dragging;
    endDrag();
    if (wasDragging && (Math.abs(W.vx) > 40 || Math.abs(W.vy) > 40)) {
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 120);
    }
  });
  video.addEventListener('pointercancel', endDrag);

  video.addEventListener('click', () => {
    if (suppressClick) return;
    const now = performance.now();
    if (now - lastClickT < 320) {
      // 双击 → 打开对话框
      clearTimeout(clickTimer);
      lastClickT = 0;
      toggleChat(true);
    } else {
      lastClickT = now;
      clickTimer = setTimeout(() => {
        lastClickT = 0;
        // 单击 → 随机做个小动作
        player.play(pick(ACT_POOL), true);
        say(pick(CLICK_LINES), 2000);
      }, 340);
    }
  });

  /* ---------- 右键菜单 ---------- */
  const menu = document.createElement('div');
  menu.className = 'yy-pet-menu';
  menu.innerHTML = `
    <button data-act="ask">问问题</button>
    <button data-act="agent">进入智能体页</button>
    <button data-act="play">做个动作</button>
    <button data-act="home">放回右下角</button>
  `;
  document.body.appendChild(menu);
  function hideMenu() { menu.classList.remove('on'); }
  function showMenu(x, y) {
    menu.style.left = clamp(x, 6, window.innerWidth - 150) + 'px';
    menu.style.top = clamp(y, 6, window.innerHeight - 200) + 'px';
    menu.classList.add('on');
  }
  video.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showMenu(e.clientX, e.clientY);
  });
  document.addEventListener('pointerdown', (e) => {
    if (!menu.contains(e.target)) hideMenu();
  }, true);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideMenu(); });

  menu.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    hideMenu();
    const act = btn.dataset.act;
    if (act === 'ask') toggleChat(true);
    else if (act === 'agent') location.href = AGENT_PAGE;
    else if (act === 'play') { player.play(pick(ACT_POOL), true); }
    else if (act === 'home') resetPos();
  });

  /* ---------- 小窗提问（DeepSeek 流式） ---------- */
  const chat = document.createElement('div');
  chat.className = 'yy-pet-chat';
  chat.innerHTML = `
    <div class="yy-pet-chat-head"><span class="hh"><img class="hh-av" src="${AVATAR_URL}" alt="" draggable="false">问问垚垚</span><button title="收起">✕</button></div>
    <div class="yy-pet-chat-log"></div>
    <form class="yy-pet-chat-form">
      <input type="text" placeholder="问我柘沟土陶的事吧…" maxlength="200" />
      <button type="submit">发送</button>
    </form>
  `;
  document.body.appendChild(chat);

  const logEl = chat.querySelector('.yy-pet-chat-log');
  const formEl = chat.querySelector('form');
  const inputEl = chat.querySelector('input');
  const closeBtn = chat.querySelector('.yy-pet-chat-head button');
  let greeting = false;

  function addMsg(cls, text) {
    const d = document.createElement('div');
    d.className = 'yy-pet-chat-msg ' + cls;
    d.textContent = text;
    logEl.appendChild(d);
    logEl.scrollTop = logEl.scrollHeight;
    return d;
  }

  function positionChat() {
    const cw = 340, ch = 460;
    let x = W.x + boxW / 2 - cw / 2;
    let y = W.y - ch - 12;
    x = clamp(x, 8, window.innerWidth - cw - 8);
    if (y < 8) y = W.y + boxH + 12;
    chat.style.left = x + 'px';
    chat.style.top = y + 'px';
  }

  function toggleChat(open) {
    const willOpen = open !== undefined ? open : !chat.classList.contains('on');
    chat.classList.toggle('on', willOpen);
    if (willOpen) {
      positionChat();
      if (!greeting) {
        greeting = true;
        addMsg('ai', '你好呀，我是垚垚！想问柘沟土陶的什么？直接打字给我就行～');
      }
      setTimeout(() => inputEl.focus(), 60);
    }
  }
  closeBtn.addEventListener('click', () => toggleChat(false));
  window.addEventListener('resize', () => { if (chat.classList.contains('on')) positionChat(); });

  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = inputEl.value.trim();
    if (!text || formEl.dataset.busy) return;
    inputEl.value = '';
    addMsg('me', text);
    formEl.dataset.busy = '1';
    formEl.querySelector('button').disabled = true;

    const aiMsg = addMsg('ai', '…');
    let full = '';
    try {
      const r = await window.SmartAI.ask(text, {
        onToken(t) {
          if (full === '') aiMsg.textContent = '';
          full += t;
          aiMsg.textContent = full;
          logEl.scrollTop = logEl.scrollHeight;
        },
        onReplace(fullText) { full = fullText; aiMsg.textContent = fullText; },
        // 回答情绪 → 做对应表情动作
        onEmotion(mood) {
          const a = EMOTION_ACT[mood];
          if (a) player.play(a, true);
        }
      });
      if (!full && r && r.text) aiMsg.textContent = r.text;
    } catch (err) {
      aiMsg.textContent = '哎呀，我这边出错了…稍后再试试？';
    }
    formEl.dataset.busy = '';
    formEl.querySelector('button').disabled = false;
    logEl.scrollTop = logEl.scrollHeight;
  });

  /* ---------- 闲置行为：说话 / 做动作 ---------- */
  let lastUserAct = performance.now(), lastAct = performance.now();
  ['pointerdown', 'keydown'].forEach((ev) =>
    document.addEventListener(ev, () => { lastUserAct = performance.now(); }, { passive: true })
  );
  setInterval(() => {
    if (W.dragging || !video.loop || formEl.dataset.busy) return;
    const now = performance.now();
    if (now - lastUserAct > 42000) {
      say(pick(LINES), 3400);
      lastUserAct = now - 22000;   // 说话后缩短下一次动作的等待
    }
    if (now - lastAct > 35000) {
      player.play(pick(ACT_POOL), true);
      lastAct = now;
    }
  }, 3000);

  /* ---------- 尺寸 / 位置恢复 ---------- */
  setSize(CFG.height);
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch (e) {}
  /* 指定了出生角落的页面不恢复拖拽位置（保持左下角，避免盖住表单） */
  if (opts.corner) {
    homePos();
  } else if (saved && typeof saved.x === 'number' && typeof saved.y === 'number') {
    W.x = clamp(saved.x, 0, maxX());
    W.y = clamp(saved.y, 0, maxY());
    render();
  }

  window.addEventListener('resize', () => {
    W.x = clamp(W.x, 0, maxX());
    W.y = clamp(W.y, 0, maxY());
    render();
    wake();
  });

  /* 启动 */
  player.play(LOOP_IDLE);
  setTimeout(() => say(pick(LINES), 3600), 900);
  wake();

  return { root, wrap, video, say, toggleChat, player, resetPos };
}

/* ============================================================
   stage 模式：智能体页的大垚垚（容器内嵌视频，点击做动作）
   ============================================================ */
function mountStage(el, opts = {}) {
  injectStyle();
  el.classList.add('yy-stage');

  const video = makeVideo();
  el.appendChild(video);
  const player = createPlayer(video);

  function layout() {
    const h = el.clientHeight || 400;
    const w = el.clientWidth || 300;
    // 人物占容器高度约 86%，脚底贴容器底
    const personH = h * 0.86;
    const videoH = personH / P_RATIO;
    const videoW = videoH * VIDEO_AR;
    video.style.width = Math.round(videoW) + 'px';
    video.style.height = Math.round(videoH) + 'px';
    video.style.left = Math.round(w / 2 - P_CX * videoW) + 'px';
    video.style.top = Math.round(h - P_BOTTOM * videoH) + 'px';
  }
  layout();
  window.addEventListener('resize', layout);

  video.addEventListener('click', () => {
    player.play(pick(ACT_POOL), true);
    opts.onTap && opts.onTap();
  });

  player.play(LOOP_IDLE);
  opts.onReady && opts.onReady();

  return {
    video, player, layout,
    act(name) { player.play(ACT[name] || pick(ACT_POOL), true); }
  };
}

/* ---------------- 对外接口 ---------------- */
window.YaoYaoPet = { widget: mountWidget, stage: mountStage };
export { mountWidget, mountStage };
