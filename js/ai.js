/* ============================================================
 * js/ai.js — 「垚垚」对话客户端
 *
 * 连接同源接口（由本目录 server.js 提供，直连 DeepSeek）：
 *    接口  →  POST /api/chat   （SSE 流式：session/token/emotion/error/done）
 *    探活  →  GET  /api/health
 *
 * 后端没启动时自动降级为「本地规则回复」，页面不会白屏。
 * ============================================================ */

window.SmartAI = (function () {
  // 页面和接口同一个服务（node server.js），所以一律用同源相对地址
  const BASE = '';
  const SESSION_KEY = 'yaoyao_session';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  let model = '';
  let sessionId = localStorage.getItem(SESSION_KEY) || null;

  /* ---------------- 离线兜底：本地知识（泗水柘沟土陶） ---------------- */
  // 后端没启动时用的静态知识，口径与 agent/persona.js 保持一致
  const RULES = [
    {
      keys: ['你好', '您好', 'hi', 'hello', '在吗', '嗨', '你是谁', '介绍一下你', '你自己', '你叫什么'],
      reply:
        '我是垚垚，泗水柘沟土陶的向导 🧡\n中间那个陶俑就是我，周围转着的五个板块是购买、定制、数据库、智能体、收藏。\n想了解柘沟的泥、窑、砚台，还是想定一件自己的器物？'
    },
    {
      keys: ['五色土', '泥料', '陶土', '什么土', '土质'],
      reply:
        '柘沟用的是当地特产「五色土」——天然呈青、红、黄、白、黑五色，属非金属矿。\n· 储量 13 亿立方米以上，埋藏浅、分布集中，全省独有、全国稀少\n· 膨胀系数小、耐高温，陶器不渗水、不返潮\n· 五色配比一变，成品的颜色和质感就跟着变，这也是定制的关键变量'
    },
    {
      keys: ['历史', '多久', '多少年', '起源', '什么时候', '大汶口', '千年'],
      reply:
        '柘沟制陶能追到六千年前的新石器时代，是大汶口文化的重要衍生地。\n· 春秋时鲁国把这里设为制陶坊镇，汉代日用陶器已成门类\n· 唐宋最盛，有「贩运到京师获利百倍」的说法\n· 改革开放初期窑口最多到过 400 余座，60 多种产品卖到 8 省 110 多个县市'
    },
    {
      keys: ['工序', '工艺', '怎么做', '制作', '烧制', '窑', '柴烧', '窑变'],
      reply:
        '一件柘沟陶器要走 20 多道工序：\n· 晒土 → 澄泥 → 揉泥陈腐 → 拉坯或盘筑 → 修坯压光 → 阴干晾晒 → 入窑烧制 → 出窑\n· 关键在泥料含水率、器壁均匀度和烧成曲线\n· 同样的泥「入窑一色，出窑万彩」，这就是窑变，颜色复制不了'
    },
    {
      keys: ['澄泥砚', '鲁柘砚', '柘砚', '砚台', '四大名砚'],
      reply:
        '鲁柘砚（柘砚）是柘沟陶土烧的澄泥砚，中国四大名砚之一。\n· 创制于公元前 51 年，唐宋兴盛，南宋以后失传，1991 年才被复原\n· 2006 年列入山东省第一批省级非遗\n· 手感温润如玉、发墨如油、不渍水不损笔，窑变出鳝鱼黄、蟹壳青、朱砂红'
    },
    {
      keys: ['品类', '品种', '都有什么', '缸', '盆', '甏', '罐', '茶具', '花瓶', '开片'],
      reply:
        '柘沟的器物大致四路：\n· 日用器（当地叫「柘沟家什」）：缸、盆、甏、罐、瓮、壶\n· 文房：澄泥砚\n· 工艺品：彩陶花瓶、开片陶、镶嵌陶、雕刻陶、漆陶\n· 生活新品：茶具泥壶、酒具泥壶、土造净水器'
    },
    {
      keys: ['购买', '买', '下单', '订单', '价格', '多少钱', '发货', '物流', '售后', '破损'],
      reply:
        '购买板块可以这样逛 🛍️\n· 按品类分了日用器、茶器酒器、文房砚台、艺术摆件、礼盒\n· 每件都标了泥料、工艺、尺寸、烧成方式和作者工坊\n· 现货一般 48 小时内发出，手工现做视工艺 7～15 天；易碎品木架加珍珠棉，运输破损凭开箱照片补发\n具体价格和库存看商品详情页，我不替你报数，免得报错。'
    },
    {
      keys: ['定制', '订制', '刻字', '落款', '尺寸', '打样', '专属', '个性化'],
      reply:
        '定制板块一件起做 🎨\n· 可定：器型（瓶／罐／壶／杯／砚／摆件）、尺寸、泥色配比、纹样（刻花／彩绘／镶嵌）、刻字落款、包装\n· 流程：选器型 → 定尺寸和泥色 → 确认纹样 → 打样确认 → 手工制作（一般 15～30 天）→ 烧制 → 质检 → 发货\n· 先说清楚：手工件尺寸有 ±5% 左右偏差，窑变颜色不能完全复制，非质量问题不退换'
    },
    {
      keys: ['数据库', '档案', '溯源', '查询', '记录', '编号'],
      reply:
        '数据库板块是柘沟的「陶器档案库」🗄️\n· 收录器型档案、泥料批次、烧成记录、工艺参数、作者工坊、历年图录\n· 每件作品有编号，能查到制作批次和烧成窑位\n· 支持按器型、年代、工艺、泥色、作者检索，也用于复刻参考和鉴定比对'
    },
    {
      keys: ['收藏', '喜欢', '收藏夹', '心愿单', '关注', '提醒'],
      reply:
        '收藏板块 ⭐\n· 看中先存进收藏夹，可以按用途分几个夹子\n· 浏览和购买记录都会留档，方便回头找\n· 加进心愿单的器物到货会提醒你'
    }
  ];

  // 越界话题：命中就拒答并引流回柘沟
  const OFF_TOPIC = [
    '天气', '股票', '基金', '房价', '彩票', '政治', '总统', '战争', '医院', '生病', '药',
    '法律', '离婚', '合同纠纷', '代码', '编程', 'python', 'java', '论文', '作业', '翻译',
    '写诗', '写文案', '作文', '旅游', '餐厅', '手机', '电脑配置', '显卡', '游戏', '电影',
    '紫砂', '景德镇', '宜兴', '德化', '建盏'
  ];

  const REFUSALS = [
    '这个我确实不懂，我只熟泗水柘沟的土陶。\n要不要说说你想定制什么器型？我帮你把泥色和尺寸理一遍。',
    '超出我的范围啦——柘沟的泥和窑才是我的活儿。\n想听听五色土为什么能烧出不同颜色吗？',
    '这方面我帮不上，脑子里只有柘沟的陶。\n你可以问我工序、品类、澄泥砚，或者页面五个板块怎么用。'
  ];

  const FALLBACKS = [
    '这个我还没把握给你准话。\n换个问法？比如「柘沟土陶的工序有哪些」「澄泥砚是什么」。',
    '嗯…这句我没接住。\n我熟的是柘沟的泥料、工艺、品类，还有购买和定制流程，从这儿问吧。',
    '我脑子里装的主要是柘沟的陶。\n要不要先从「五色土有哪几种」聊起？'
  ];

  function localReply(text) {
    const t = String(text || '').toLowerCase();

    let best = null;
    let bestScore = 0;
    for (const rule of RULES) {
      let score = 0;
      for (const k of rule.keys) if (t.includes(k.toLowerCase())) score += k.length;
      if (score > bestScore) { bestScore = score; best = rule; }
    }

    if (best && bestScore > 0) return best.reply;

    // 没命中柘沟知识，再看是不是明显越界
    if (OFF_TOPIC.some((k) => t.includes(k))) {
      return REFUSALS[Math.floor(Math.random() * REFUSALS.length)];
    }

    return FALLBACKS[Math.floor(Math.random() * FALLBACKS.length)];
  }

  /* ---------------- 工具 ---------------- */
  function withTimeout(ms) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    return { signal: ctrl.signal, done: () => clearTimeout(timer) };
  }

  /** 解析 SSE 流 */
  async function consume(res, handlers) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';
    let errMsg = '';

    // 后端会在正文后面附一个 <emo:happy> 标记（done 时才清洗）。
    // 流式阶段要自己过滤掉，避免用户看到它闪一下。
    // 注意：标记可能被切成任意 token 片段（如 '。<' + 'emo' + ':h'...），
    // 所以只要出现未闭合的 '<'，就把它之后的内容全部扣住。
    let emitBuf = '';
    const pushToken = (piece) => {
      emitBuf += piece;
      emitBuf = emitBuf.replace(/<emo:\s*\w*\s*>/gi, ''); // 完整标记直接删
      emitBuf = emitBuf.replace(/\*\*/g, '');              // markdown 加粗星号剥掉

      // 标记可能被切成任意 token 片段：未闭合的 '<' 和结尾悬着的 '*' 都先扣住
      let holdIdx = emitBuf.lastIndexOf('<');
      const star = emitBuf.match(/\*+$/);
      if (star && (holdIdx === -1 || star.index > holdIdx)) holdIdx = star.index;

      let out;
      if (holdIdx === -1) {
        out = emitBuf;
        emitBuf = '';
      } else {
        out = emitBuf.slice(0, holdIdx);
        emitBuf = emitBuf.slice(holdIdx);
      }
      if (!out) return;
      full += out;
      handlers.onToken && handlers.onToken(out);
    };
    const flushEmit = () => {
      if (emitBuf) {
        const rest = emitBuf.replace(/\*/g, '');
        emitBuf = '';
        if (!rest) return;
        full += rest;
        handlers.onToken && handlers.onToken(rest);
      }
    };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() || '';

      for (const block of blocks) {
        if (!block.trim()) continue;

        let event = 'message';
        let data = '';
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) data += line.slice(5).trim();
        }
        if (!data) continue;

        let payload;
        try { payload = JSON.parse(data); } catch (e) { continue; }

        if (event === 'session') {
          if (payload.session_id) {
            sessionId = payload.session_id;
            localStorage.setItem(SESSION_KEY, sessionId);
          }
        } else if (event === 'token') {
          pushToken(payload.text || '');
        } else if (event === 'emotion') {
          // 垚垚的情绪（由回答末尾的 <emo:xxx> 剥出），页面拿去做表情动作
          handlers.onEmotion && handlers.onEmotion(payload.mood || 'neutral');
        } else if (event === 'error') {
          errMsg = payload.message || '未知错误';
        } else if (event === 'done') {
          // 后端给的是清洗后的全文，用它兜底校正一次
          const finalText = (payload.text || full).replace(/\*\*/g, '');
          if (finalText && finalText !== full) {
            full = finalText;
            handlers.onReplace && handlers.onReplace(finalText);
          }
        }
      }
    }

    flushEmit();
    return { text: full, error: errMsg };
  }

  /* ---------------- 对外接口 ---------------- */
  return {
    /** 探活：页面加载时调用，决定状态灯 */
    async probe() {
      const t = withTimeout(1800);
      try {
        const res = await fetch(BASE + '/api/health', { signal: t.signal });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          model = data.model || '';
          return { online: true, model };
        }
      } catch (e) {
        /* 服务没启动，走离线 */
      } finally {
        t.done();
      }
      return { online: false, model: '' };
    },

    /** 清空会话 */
    async reset() {
      if (sessionId) {
        try {
          await fetch(`${BASE}/api/reset?session_id=${encodeURIComponent(sessionId)}`, { method: 'POST' });
        } catch (e) { /* 忽略 */ }
      }
      sessionId = null;
      localStorage.removeItem(SESSION_KEY);
    },

    /** 切换到指定后端会话（多对话记忆用）；传空则开新会话 */
    setSession(id) {
      sessionId = id || null;
      if (sessionId) localStorage.setItem(SESSION_KEY, sessionId);
      else localStorage.removeItem(SESSION_KEY);
    },

    /** 当前后端会话 id（本轮回答结束后取走存档） */
    getSession() {
      return sessionId;
    },

    /**
     * 发起一轮对话
     * @param {string} text
     * @param {{onToken?:Function,onReplace?:Function}} handlers
     * @returns {Promise<{text:string, error?:string, local?:boolean}>}
     */
    async ask(text, handlers = {}) {
      try {
        const res = await fetch(BASE + '/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            session_id: sessionId
          })
        });

        if (!res.ok || !res.body) throw new Error('HTTP ' + res.status);
        return await consume(res, handlers);
      } catch (e) {
        /* 服务没启动 / 请求失败 → 走下面的离线兜底 */
      }

      // ---- 离线兜底：按打字节奏吐字 ----
      const reply = localReply(text);
      const chunks = reply.match(/[\s\S]{1,2}/g) || [reply];
      for (const c of chunks) {
        handlers.onToken && handlers.onToken(c);
        await wait(14);
      }
      return { text: reply, local: true };
    }
  };
})();
