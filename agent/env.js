/**
 * agent/env.js — 读取「页面」目录下的 .env（零依赖）
 *
 * 必须最先 require，之后其它模块才能读到 process.env 里的配置。
 * 已存在的环境变量优先（方便部署时用系统环境变量覆盖）。
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ENV_PATH = path.join(__dirname, '..', '.env');

function load() {
  if (!fs.existsSync(ENV_PATH)) return;

  const raw = fs.readFileSync(ENV_PATH, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const text = line.trim();
    if (!text || text.startsWith('#')) continue;

    const eq = text.indexOf('=');
    if (eq === -1) continue;

    const key = text.slice(0, eq).trim();
    let value = text.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

load();

module.exports = { ENV_PATH };
