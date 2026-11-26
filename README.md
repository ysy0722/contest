# 垚垚 · 泗水柘沟土陶 — 智能交互站点

登录书页 → 环绕轨道主页（往下滚动有杂志式内容区）→ 五个板块页面（商城、定制器、纹样库、智能体、个人中心）。
一个 `node server.js` 全部托管，AI 对话直连 DeepSeek（带商品查询工具 + 情绪表情）。

## 浏览顺序

```
登录页 index.html  ──登录成功──▶  主页 home.html  ──点卡片──▶  五个板块
 （立体书+墨迹）            （首屏垚垚立绘+环绕轨道，往下滚动      │
                              精选器物/工序/定制/认识垚垚）        ├─ 商城 pages/shop.html（35 件 + 购物袋/结算/支付）
    ▲                                    │                        ├─ 定制 pages/customize.html（四步定制器）
    └────── 点右上角「退出」──────────────┘                        ├─ 数据库 pages/database.html（纹样库：六种工艺 + 作品）
                                                                  ├─ 智能体 pages/agent.html
                                                                  └─ 我的 pages/account.html（订单/收藏/定做/地址）
```

## 运行

双击 **`启动.bat`**：启动服务 + 自动打开浏览器（进的是登录页）。
命令行等效：`node server.js`（或 `npm start`），访问 http://localhost:5173。
VSCode 里 **Ctrl+Shift+B** 也可以。

> 必须通过 http 访问：AI 对话接口与 ES 模块脚本在直接双击 html（file://）下无法工作。
> 改了 `.env` 要重启服务。

## 登录

- 默认：**任意姓名 + 合法 11 位手机号**即可进入（演示用）。
- 想限定账号：打开 `js/login.js` 顶部的 `ACCOUNTS`，按格式加一行
  `{ name: "张三", phone: "13800138000" }`，名单外一律拒进。
- 登录状态存 `sessionStorage`（`localStorage` 做兜底，关掉浏览器就退出）；
  主页右上角「退出」可手动登出。

## 目录

```
contest/
├─ index.html              登录书页（会眨眼的垚垚 + 墨迹晕开）
├─ home.html               首屏轨道主页（往下滚动：封面/器物/工法/定制/故事/认识垚垚）
├─ 404.html                404 页
├─ css/
│   ├─ style.css           样式入口（@import 下面六个文件，顺序即级联优先级）
│   ├─ base.css            基础层：变量 / 重置 / 顶栏 / 子页面骨架
│   ├─ stage.css           舞台层：轨道 / 垚垚立绘眼睛 / 环绕卡片
│   ├─ chat.css            对话层：问问垚垚面板（主页隐藏，保留复用）
│   ├─ magazine.css        内容层：主页杂志章节 + 全站页脚
│   ├─ theme-apricot.css   主题层：杏陶水彩覆盖（必须最后加载）
│   ├─ cover.css           封面层：首屏后封面页版式
│   ├─ pages.css           商城系子页样式
│   ├─ db.css              纹样库样式
│   └─ login.css           登录页样式
├─ js/
│   ├─ login.js            登录校验 + 墨迹画布 + 眼睛动画
│   ├─ main.js             轨道排布 / 抽屉式拖拽 / 卡片配置
│   ├─ database.js         纹样库逻辑（增删改查 / 筛选 / 导出 / 组合器）
│   ├─ doll-eyes.js        多立绘眼神跟随 + 同步眨眼（共享）
│   ├─ yaoyao-pet.js       2D 视频桌宠（右下角小垚垚 + 智能体页大舞台）
│   ├─ store.js            购物袋/订单/收藏/定做/地址（localStorage）
│   ├─ ai.js               DeepSeek 客户端 + 多会话记忆 + 离线兜底
│   ├─ site-footer.js      全站页脚自动注入
│   └─ data/               纯数据文件
│       ├─ products-data.js  商城商品数据（与 agent/data/products.json 同源）
│       ├─ crafts-data.js    六种工艺数据（纹样库/定制器/收藏共用）
│       ├─ stories-data.js   工艺故事章数据
│       └─ motifs-data.js    纹样库 41 条母题档案（database.html 用）
├─ pages/
│   ├─ agent.html          智能体页（左侧大垚垚 + 聊天列表 + DeepSeek 对话）
│   ├─ shop.html           商城（35 件商品，分类筛选）
│   ├─ product.html        商品详情（规格/数量/加购/收藏）
│   ├─ cart.html           购物袋（满 300 包邮）
│   ├─ checkout.html       结算（地址 + 模拟支付）
│   ├─ pay-result.html     支付结果
│   ├─ customize.html      定制器（器型/工艺/釉色/纹样位置 + 实时预览）
│   ├─ account.html        个人中心（订单/收藏/定做/地址）
│   ├─ database.html       纹样数据库（41 条母题档案 + 组合器）
│   ├─ story.html          工艺故事详情页
│   └─ board.html          备用占位页
├─ assets/
│   ├─ bg/                 全站背景图（杏陶水彩纸面）
│   ├─ character/          垚垚立绘：底图 + 双眼虹膜 + 登录书页背景
│   ├─ pet/                桌宠形象（avatar.webp 头像 + 7 段透明 webm 动作）
│   ├─ products/           商城商品图（35 张 webp）
│   ├─ motifs/             纹样库母题图（41 张 png）
│   └─ site/               站点级图片（首页封面碗 cover-bowl.webp）
├─ agent/                  DeepSeek 接入（env / deepseek / persona / tools，仅服务端）
├─ server.js               静态托管 + /api/health · /api/chat(SSE) · /api/reset
├─ .env                    DeepSeek 密钥（勿外传，已在 .gitignore）
├─ .env.example            配置模板
├─ package.json
└─ 启动.bat                双击启动并打开浏览器
```

## 主页五个板块

五个板块全部是真页面：商城 / 定制 / 数据库 / 智能体 / 我的。
入口在 `js/main.js` 顶部 `CONFIG.items`。

## 小垚垚桌宠（js/yaoyao-pet.js）

数据库 / 定制 / 购买等页面右下角的小垚垚 + 智能体页的大垚垚，用的是 2D 透明
webm 视频形象（assets/pet/）：

- 拖拽跟手（弹簧物理）、甩出去会抛掷弹跳、落地 Q 弹挤压
- 双击打开提问小窗、单击做小动作；提问时垚垚呈"思考"状态（DeepSeek 流式）
- 右键菜单：问问题 / 进入智能体页 / 做个动作 / 放回右下角
- 位置与大小记忆在 localStorage（yy-pet-pos-v1 / yy-pet-h-v1）

改台词：`js/yaoyao-pet.js` 顶部 `LINES / CLICK_LINES`；换动作池：`ACT_POOL`。

## 纹样数据库（pages/database.html）

41 条母题档案：新增 / 编辑 / 删除、筛选、全文检索、导出 JSON/CSV/SQL、纹样组合器。
数据在 `js/data/motifs-data.js`，逻辑在 `js/database.js`，样式在 `css/db.css`，
母题图在 `assets/motifs/`，改动存 localStorage。
六种工艺数据（`js/data/crafts-data.js`）供定制器与垚垚 craft_info 工具使用。

## AI 对话（DeepSeek）

`server.js` 提供 `/api/health` · `/api/chat`(SSE 流式) · `/api/reset`，
密钥在根目录 `.env`（`DEEPSEEK_API_KEY`，已在 `.gitignore`，不上传不下发浏览器）。
后端没启动时页面自动用内置知识回复，不会白屏。
改垚垚的人设/知识：`agent/persona.js`；离线兜底：`js/ai.js` 里的 `RULES`。
