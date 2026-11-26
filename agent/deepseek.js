/**
 * agent/deepseek.js — 直接调用 DeepSeek（OpenAI 兼容接口），带流式与情绪标记过滤
 *
 * 配置来自「页面」目录下的 .env（服务端读取，密钥不会下发到浏览器）：
 *   DEEPSEEK_API_KEY   你的 DeepSeek Key（必填）
 *   DEEPSEEK_BASE_URL  默认 https://api.deepseek.com/v1
 *   MODEL              默认 deepseek-chat
 *
 * 对外只有一个异步生成器 streamChat()：
 *   产出 { type:'token', text }  —— 逐字内容（已剥掉 <emo:xxx> 情绪标记）
 *   产出 { type:'emotion', mood } —— 本轮情绪（一次，前端目前不消费，留着备用）
 * 结束后由调用方（server.js）拼接全文、存会话。
 */

'use strict';

const { SYSTEM_PROMPT, MOODS } = require('./persona');
const { TOOL_SCHEMAS, runTool } = require('./tools');

const API_KEY = (process.env.DEEPSEEK_API_KEY || '').trim();
const BASE_URL = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
const MODEL = (process.env.MODEL || 'deepseek-chat').trim();
const TEMPERATURE = Number(process.env.TEMPERATURE || 0.7);
const MAX_TOKENS = Number(process.env.MAX_TOKENS || 800);

const hasKey = () => API_KEY.length > 8;

/** 把 <emo:xxx> 从流里剥掉，同时记录情绪；其它尖括号内容原样保留 */
function createEmotionFilter() {
  let pending = '';
  let mood = 'neutral';
  const EMOTION_TAG = /^<emo:\s*([a-zA-Z]+)\s*>$/;

  return {
    get mood() { return mood; },
    /** 吃进一段增量，返回可以立刻吐给前端的文本 */
    push(chunk) {
      pending += chunk;
      let out = '';
      for (;;) {
        const lt = pending.indexOf('<');
        if (lt === -1) {
          out += pending;
          pending = '';
          return out;
        }
        if (lt > 0) {
          out += pending.slice(0, lt);
          pending = pending.slice(lt);
        }
        const gt = pending.indexOf('>');
        if (gt === -1) return out;            // 标记还没收全，先扣住
        const tag = pending.slice(0, gt + 1);
        const m = tag.match(EMOTION_TAG);
        if (m) {
          const v = m[1].toLowerCase();
          if (MOODS.includes(v)) mood = v;
        } else {
          out += tag;                          // 不是情绪标记，原样输出
        }
        pending = pending.slice(gt + 1);
      }
    },
    /** 流结束时把还扣着的残余吐出来 */
    flush() {
      const rest = pending;
      pending = '';
      return rest;
    }
  };
}

/**
 * 调 DeepSeek 流式接口（带工具调用循环）
 *
 * 流程：流式请求 → 边收边吐 token → 若模型要求调工具，执行工具后把结果
 * 喂回去继续下一轮（最多 MAX_STEPS 轮）；模型给出不带工具调用的最终回答时，
 * 先发一次 {type:'emotion'}，再结束。
 *
 * @param {string} message 用户这句话
 * @param {Array<{role:string, content:string}>} history 最近若干轮
 * @param {object} [opts] { onTool?:Function(name,args,result) 调试回调 }
 * @returns {AsyncGenerator<{type:string, text?:string, mood?:string}>}
 */
async function* streamChat(message, history = [], opts = {}) {
  if (!hasKey()) {
    throw new Error('未配置 DEEPSEEK_API_KEY（在「页面」目录的 .env 里填写）');
  }

  const baseMessages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history.slice(-20),
    { role: 'user', content: message }
  ];

  const filter = createEmotionFilter();
  let emotionSent = false;
  const MAX_STEPS = 6;

  /** 每轮流式请求共用的增量状态：累积 content 与 tool_calls */
  function makeStreamState() {
    return {
      content: '',
      toolCalls: {},   // index -> { id, name, arguments }
      /** 吃一行 SSE data，返回可吐给前端的文本增量 */
      feed(json, filter) {
        const choice = json.choices && json.choices[0];
        const delta = choice && (choice.delta || choice.message);
        if (!delta) return '';
        let out = '';
        const piece = delta.content;
        if (piece) {
          this.content += piece;
          out = filter.push(piece);
        }
        for (const tc of delta.tool_calls || []) {
          const idx = tc.index || 0;
          const slot = (this.toolCalls[idx] = this.toolCalls[idx] || { id: '', name: '', arguments: '' });
          if (tc.id) slot.id = tc.id;
          if (tc.function) {
            if (tc.function.name) slot.name += tc.function.name;
            if (tc.function.arguments) slot.arguments += tc.function.arguments;
          }
        }
        return out;
      }
    };
  }

  // —— 工具调用循环 ——
  const messages = baseMessages.slice();

  for (let step = 1; step <= MAX_STEPS; step++) {
    // requestOnce 是生成器风格的包装：把 token 逐个往外吐
    const state = yield* (async function* () {
      const res = await fetch(BASE_URL + '/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + API_KEY
        },
        body: JSON.stringify({
          model: MODEL,
          messages,
          tools: TOOL_SCHEMAS,
          stream: true,
          temperature: TEMPERATURE,
          max_tokens: MAX_TOKENS
        })
      });

      if (!res.ok || !res.body) {
        const detail = await res.text().catch(() => '');
        throw new Error('DeepSeek ' + res.status + (detail ? ' · ' + detail.slice(0, 200) : ''));
      }

      const st = makeStreamState();
      const decoder = new TextDecoder('utf-8');
      let buf = '';
      for await (const chunk of res.body) {
        buf += decoder.decode(chunk, { stream: true });
        let nl;
        while ((nl = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (!data || data === '[DONE]') continue;
          let json;
          try { json = JSON.parse(data); } catch { continue; }
          const visible = st.feed(json, filter);
          if (visible) yield { type: 'token', text: visible };
        }
      }
      return st;
    })();

    const toolCalls = Object.values(state.toolCalls);

    if (!toolCalls.length) {
      // 最终回答
      const tail = filter.flush();
      if (tail) yield { type: 'token', text: tail };
      if (!emotionSent) {
        emotionSent = true;
        yield { type: 'emotion', mood: filter.mood };
      }
      return;
    }

    // 有工具调用：记入消息，执行，结果喂回
    messages.push({
      role: 'assistant',
      content: state.content || null,
      tool_calls: toolCalls.map((tc, i) => ({
        id: tc.id || `call_${i}`,
        type: 'function',
        function: { name: tc.name, arguments: tc.arguments || '{}' }
      }))
    });

    for (let i = 0; i < toolCalls.length; i++) {
      const tc = toolCalls[i];
      let args = {};
      try { args = JSON.parse(tc.arguments || '{}'); } catch { /* 参数坏就空参 */ }
      const result = runTool(tc.name, args);
      if (opts.onTool) {
        try { opts.onTool(tc.name, args, result); } catch { /* 调试回调不干扰主流程 */ }
      }
      messages.push({
        role: 'tool',
        tool_call_id: tc.id || `call_${i}`,
        content: result
      });
    }
    // 继续下一轮（filter 状态延续，情绪标记通常只在最后一轮）
  }

  // 步数用尽：把已有内容收尾
  const tail = filter.flush();
  if (tail) yield { type: 'token', text: tail };
  if (!emotionSent) {
    emotionSent = true;
    yield { type: 'emotion', mood: filter.mood };
  }
}

module.exports = {
  streamChat,
  hasKey,
  MODEL,
  BASE_URL
};
