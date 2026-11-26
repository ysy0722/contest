/* ============================================================
 * js/site-footer.js — 全站统一页脚（自动注入）
 * 引入本脚本的页面，若 body 里还没有 <footer>，就在末尾补一个。
 * 首页（自带 hb-foot）和数据库页（自带 footer）不会重复注入。
 * ============================================================ */
(function () {
  function build() {
    if (document.querySelector('footer')) return;   // 已有页脚的页面不重复加
    var f = document.createElement('footer');
    f.className = 'sf';
    f.innerHTML =
      '<div class="sf-in">' +
        '<div class="sf-brand"><span class="sf-dot"></span>垚·陶 · 泗水柘沟土陶</div>' +
        '<nav class="sf-nav">' +
          '<a href="../home.html">首页</a>' +
          '<a href="shop.html">逛陶器</a>' +
          '<a href="customize.html">自己定做</a>' +
          '<a href="database.html">纹样数据库</a>' +
          '<a href="agent.html">问问垚垚</a>' +
          '<a href="account.html">个人中心</a>' +
        '</nav>' +
        '<div class="sf-fine">手作有温度，色差是性格 · 定做周期 20–30 天 · 现货 48 小时内发出</div>' +
      '</div>';
    document.body.appendChild(f);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', build);
  } else {
    build();
  }
})();
