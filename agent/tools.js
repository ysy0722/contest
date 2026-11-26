/**
 * agent/tools.js — 垚垚的查询工具（服务端专用）
 *
 * 移植自 pp-main 的 agent/src/tools.py：四个只读工具，全部查本地商品数据，
 * 供 DeepSeek 工具调用（function calling）使用：
 *   search_products  按器型/工艺/用途/釉色/价格搜商品
 *   get_product      按 SKU 查单件详情
 *   list_categories  类目概览
 *   craft_info       工艺讲解
 *
 * 数据：agent/data/products.json（35 件宠物陶器，改数据直接改这个文件）。
 */

'use strict';

const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, 'data', 'products.json');

let cache = null;
function loadData() {
  if (!cache) {
    try {
      cache = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    } catch (e) {
      cache = { categories: [], products: [] };
    }
  }
  return cache;
}

const allProducts = () => loadData().products || [];
const allCategories = () => loadData().categories || [];

function brief(p) {
  const stock = p.stock > 0 ? `库存${p.stock}` : '已售罄';
  const custom = p.customizable ? '可定制' : '不定制';
  return `${p.sku}｜${p.name}｜¥${p.price}｜${p.category}｜${p.craft}｜${p.size}｜${p.glaze}｜${stock}｜${custom}`;
}

/* ---------------- 工具 1：按条件搜商品 ---------------- */
function searchProducts({ keyword = '', max_price = 0, only_customizable = false } = {}) {
  let items = allProducts();
  const kw = (keyword || '').trim();
  if (kw) {
    const terms = kw.split(/[\s,，、]+/).filter(Boolean);
    const hit = (p) => {
      const blob = ['name', 'category', 'categoryShort', 'craft', 'glaze', 'usage', 'intro']
        .map((k) => String(p[k] || '')).join(' ') + ' ' + (p.tags || []).join(' ');
      return terms.some((t) => blob.includes(t));
    };
    items = items.filter(hit);
  }
  if (max_price && max_price > 0) items = items.filter((p) => p.price <= max_price);
  if (only_customizable) items = items.filter((p) => p.customizable);

  if (!items.length) {
    return '没有找到符合条件的器物。可以放宽条件，或者看看五个类目：宠物食盆、宠物水碗、宠物挂牌、宠物摆件、宠物纪念罐。';
  }
  items.sort((a, b) => a.price - b.price);
  const lines = [`找到 ${items.length} 件：`];
  lines.push(...items.slice(0, 8).map(brief));
  if (items.length > 8) lines.push(`（还有 ${items.length - 8} 件，可以加条件缩小范围）`);
  return lines.join('\n');
}

/* ---------------- 工具 2：单件详情 ---------------- */
function getProduct({ sku } = {}) {
  const code = String(sku || '').trim().toUpperCase();
  const p = allProducts().find((x) => x.sku.toUpperCase() === code);
  if (!p) return `没有编号为 ${sku} 的器物。`;
  return [
    `${p.name}（${p.sku}）`,
    `类目：${p.category}｜工艺：${p.craft}｜釉色：${p.glaze}`,
    `价格：¥${p.price}｜尺寸：${p.size}｜容量：${p.capacity}`,
    `材质：${p.material}｜烧成：${p.process}`,
    `库存：${p.stock}｜交期：${p.leadTime}`,
    `介绍：${p.intro}`
  ].join('\n');
}

/* ---------------- 工具 3：类目概览 ---------------- */
function listCategories() {
  const cats = allCategories();
  const prods = allProducts();
  const lines = ['五个类目：'];
  for (const c of cats) {
    const n = prods.filter((p) => p.category === c.name).length;
    lines.push(`- ${c.name}（${c.en}）：${n} 件。${c.note}`);
  }
  return lines.join('\n');
}

/* ---------------- 工具 4：工艺说明 ---------------- */
const CRAFT_NOTES = {
  绞胎: '两种泥叠在一起拉，纹路是泥自己的走向，不是画上去的。每件纹路都不同。',
  五色陶土: '五种颜色的土分段拼在一只器物上，色块排布随机，两件不会完全一样。',
  窑变: '靠窑里的气氛和温度让釉自己发色，同窑不同位置颜色都不同，实物和照片一定有差异。',
  柘红素陶: '含铁量高的红陶土，不施釉，靠泥本色和温度定色。表面有颗粒感，会吸水。',
  刻花: '坯体半干时走刀刻出花纹，泥太湿会塌、太干会崩。刻掉的地方不再回来。',
  素陶原色: '完全不施釉，保留泥的原始手感，用久了会慢慢变深，不适合长期盛水。'
};

function craftInfo({ name } = {}) {
  const key = String(name || '').trim();
  for (const k of Object.keys(CRAFT_NOTES)) {
    if (k.includes(key) || key.includes(k)) return `${k}：${CRAFT_NOTES[k]}`;
  }
  return '目前有六种工艺：绞胎、五色陶土、窑变、柘红素陶、刻花、素陶原色。想问哪一种？';
}

/* ---------------- 工具注册表（OpenAI function calling 格式） ---------------- */
const TOOLS = {
  search_products: {
    fn: searchProducts,
    schema: {
      type: 'function',
      function: {
        name: 'search_products',
        description: '在店里按器型、工艺、用途或釉色搜索器物。用户问"有没有猫用的碗""一千以内有什么"这类问题时用。',
        parameters: {
          type: 'object',
          properties: {
            keyword: { type: 'string', description: '关键词，可以是器型（食盆/水碗/挂牌/摆件/纪念罐）、工艺（绞胎/窑变/刻花/五色/柘红/素陶）、用途（猫/犬/幼宠/双宠/人宠同系）或釉色。留空表示不限。' },
            max_price: { type: 'number', description: '最高价，单位元。0 表示不限。' },
            only_customizable: { type: 'boolean', description: '只看可以定做的。' }
          }
        }
      }
    }
  },
  get_product: {
    fn: getProduct,
    schema: {
      type: 'function',
      function: {
        name: 'get_product',
        description: '查一件器物的详细信息：价格、尺寸、容量、材质、库存、交期、介绍。知道 SKU 时用。',
        parameters: {
          type: 'object',
          properties: { sku: { type: 'string', description: '商品编号，例如 ZG-SB-01' } },
          required: ['sku']
        }
      }
    }
  },
  list_categories: {
    fn: listCategories,
    schema: {
      type: 'function',
      function: {
        name: 'list_categories',
        description: '列出五个类目和各类目的件数、说明。用户问"你们都卖什么"时用。',
        parameters: { type: 'object', properties: {} }
      }
    }
  },
  craft_info: {
    fn: craftInfo,
    schema: {
      type: 'function',
      function: {
        name: 'craft_info',
        description: '解释一种工艺是怎么做的。用户问"绞胎是什么""窑变为什么颜色不一样"时用。',
        parameters: {
          type: 'object',
          properties: { name: { type: 'string', description: '工艺名，六选一：绞胎、五色陶土、窑变、柘红素陶、刻花、素陶原色' } },
          required: ['name']
        }
      }
    }
  }
};

const TOOL_SCHEMAS = Object.values(TOOLS).map((t) => t.schema);

/** 执行工具。异常转成文本返回给模型，让模型能自我修正。 */
function runTool(name, args = {}) {
  const t = TOOLS[name];
  if (!t) return `[错误] 不存在工具 ${name}，可用工具：${Object.keys(TOOLS).join('、')}`;
  try {
    return String(t.fn(args));
  } catch (err) {
    return `[工具执行失败] ${err.name}: ${err.message}`;
  }
}

module.exports = { TOOL_SCHEMAS, runTool, loadData };
