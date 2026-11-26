/* ============================================================
 * js/doll-eyes.js — 垚垚立绘的眼睛动画（登录页同款）
 * 结构要求（与 css 里 .doll__* 配套）：
 *   .doll__figure
 *     ├─ img.doll__img          底图（眼睛区域已修补）
 *     └─ span.doll__eye ×2
 *          ├─ img.doll__iris    虹膜圆片（跟随鼠标 / 发呆游移）
 *          └─ .doll__lid        眼皮（眨眼时落下）
 * 用法：<script src="js/doll-eyes.js"></script> 放在 DOM 之后。
 * ============================================================ */
(function () {
  function init() {
    var figures = Array.prototype.slice.call(document.querySelectorAll('.doll__figure'));
    var eyes = Array.prototype.slice.call(document.querySelectorAll('.doll__eye'));
    if (!figures.length || !eyes.length) return;
    // 每只眼睛记住自己所属的立绘（页面可以有多只垚垚）
    var pairs = eyes.map(function (p) {
      return { el: p, fig: p.closest('.doll__figure') || figures[0] };
    });
    var eyeOf = function (fig) { return pairs.filter(function (x) { return x.fig === fig; }); };

    var MAX = 3; // 眼球最大位移（显示像素）。幅度太大露出大片修补区会显得"空白"

    // 每个立绘各自一套目标/当前位移（首屏与页尾的垚垚看向各自最近的鼠标方向）
    var st = new Map();
    figures.forEach(function (f) { st.set(f, { tx: 0, ty: 0, cx: 0, cy: 0 }); });
    var lastMove = 0;

    window.addEventListener('pointermove', function (e) {
      lastMove = performance.now();
      figures.forEach(function (f) {
        var r = f.getBoundingClientRect();
        var dx = e.clientX - (r.left + r.width / 2);
        var dy = e.clientY - (r.top + r.height * 0.4);
        var dist = Math.hypot(dx, dy) || 1;
        var k = Math.min(1, dist / 240) * MAX;
        var s = st.get(f);
        s.tx = (dx / dist) * k;
        s.ty = (dy / dist) * k * 0.7;
      });
    });

    (function follow() {
      // 鼠标静止后开始发呆：缓慢游移，偶尔"对眼"
      var idle = performance.now() - lastMove > 1800;
      var gx = 0, gy = 0;
      if (idle) {
        var t = performance.now() / 1000;
        gx = Math.sin(t * 0.55) * 1.2;
        gy = Math.cos(t * 0.8) * 0.8;
      }

      figures.forEach(function (f) {
        var s = st.get(f);
        s.cx += (s.tx + gx - s.cx) * 0.08; // 缓动慢半拍，眼神更柔
        s.cy += (s.ty + gy - s.cy) * 0.08;
        eyeOf(f).forEach(function (x, i) {
          var dx = i === 0 ? s.cx + 0.5 : s.cx - 0.5; // 两眼略微不同步
          x.el.style.transform =
            'translate(calc(-50% + ' + dx.toFixed(2) + 'px), calc(-50% + ' + s.cy.toFixed(2) + 'px))';
        });
      });
      requestAnimationFrame(follow);
    })();

    /* 眨眼：所有垚垚一起眨 */
    (function blink() {
      eyes.forEach(function (el) {
        el.classList.add('is-blinking');
        setTimeout(function () { el.classList.remove('is-blinking'); }, 300);
      });
      setTimeout(blink, 1600 + Math.random() * 3200);
    })();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
