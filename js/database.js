/* 柘沟纹样库 v0.2
   纯前端 · 无依赖 · 数据存 localStorage · 可导出 JSON / CSV / SQL */
(function () {
  'use strict';

  var STORE = 'zhegou.patterns.v2';

  var GROUPS = {
    A: '几何骨架', B: '编织与压印', C: '草木', D: '动物',
    E: '吉祥与文字', F: '柘沟肌理', G: '堆贴与附加'
  };
  var G_PREFIX = { A: '01', B: '02', C: '03', D: '04', E: '05', F: '06', G: '07' };
  var STATUS = ['候选', '审定', '存疑', '废弃'];
  var STATUS_CLASS = { '候选': '', '审定': 'ok', '存疑': 'q', '废弃': 'old' };

  var state = {
    items: [], q: '', group: '', cat: '', era: '', sort: 'default',
    current: null, mode: 'view', pendingImg: null
  };
  var PH = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420"><rect width="420" height="420" fill="#EFE4CF"/><text x="210" y="216" font-size="19" fill="#B9A78D" text-anchor="middle" font-family="sans-serif">尚无图像</text></svg>');

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function today() {
    var d = new Date(), m = String(d.getMonth() + 1).padStart(2, '0'), x = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + x;
  }
  function uniq(a) { var o = []; a.forEach(function (v) { if (v && o.indexOf(v) === -1) o.push(v); }); return o; }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove('on'); }, 2000);
  }

  /* ---------------- 存储 ---------------- */
  var storageOK = true;
  function load() {
    try {
      var raw = localStorage.getItem(STORE);
      if (raw) {
        var d = JSON.parse(raw);
        if (Array.isArray(d)) return d.map(fixOldImgPath);
      }
    } catch (e) { storageOK = false; }
    return null;
  }
  /* 纹样图曾放在 pages/db/assets/motifs/，后统一挪到根 assets/motifs/；
     旧 localStorage 里存的还是老相对路径，读取时顺手纠正 */
  function fixOldImgPath(it) {
    ['img', 'img0'].forEach(function (k) {
      if (it && typeof it[k] === 'string') {
        it[k] = it[k].replace(/^(?:..\/)*(?:pages\/db\/)?assets\/motifs\//, '../assets/motifs/');
      }
    });
    return it;
  }
  function persist() {
    if (!storageOK) return;
    try { localStorage.setItem(STORE, JSON.stringify(state.items)); }
    catch (e) {
      storageOK = false;
      toast('本机存储已满或不可用，请导出 JSON 备份');
    }
  }
  function seed() { return (window.ZG_DATA || []).map(function (r) { return Object.assign({}, r); }); }

  /* ---------------- 派生 ---------------- */
  function allCats() { return uniq(state.items.map(function (i) { return i.cat; })).sort(); }
  function allEras() { return uniq(state.items.map(function (i) { return i.era; })).sort(); }
  function allStructs() { return uniq(state.items.map(function (i) { return i.structure; })).sort(); }
  function allTechs() { return uniq(state.items.map(function (i) { return i.tech; })).sort(); }

  function nextId(group) {
    var pre = G_PREFIX[group] || '09', max = 0;
    state.items.forEach(function (it) {
      var m = String(it.id || '').match(/^ZG-[A-Z]-(\d{2})(\d{2})$/);
      if (m && m[1] === pre) max = Math.max(max, parseInt(m[2], 10));
    });
    return 'ZG-T-' + pre + String(max + 1).padStart(2, '0');
  }

  /* ---------------- 渲染：列表 ---------------- */
  function filtered() {
    var q = state.q.trim().toLowerCase();
    return state.items.filter(function (d) {
      if (state.group && d.group !== state.group) return false;
      if (state.cat && d.cat !== state.cat) return false;
      if (state.era && d.era !== state.era) return false;
      if (!q) return true;
      var hay = [d.id, d.name, d.alias, d.desc, d.meaning, d.cat, d.method, d.pos, d.wares,
        (d.elements || []).join('')].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }

  function renderFilters() {
    var g = $('#f-group');
    g.innerHTML = '<option value="">全部分组</option>' + Object.keys(GROUPS).map(function (k) {
      return '<option value="' + k + '">' + k + ' · ' + GROUPS[k] + '</option>';
    }).join('');
    g.value = state.group;

    [['#f-cat', allCats(), state.cat, '全部类别'],
     ['#f-era', allEras(), state.era, '全部时期']].forEach(function (cfg) {
      var sel = $(cfg[0]);
      sel.innerHTML = '<option value="">' + cfg[3] + '</option>' + cfg[1].map(function (v) {
        return '<option value="' + esc(v) + '">' + esc(v) + '</option>';
      }).join('');
      sel.value = cfg[2];
    });
  }

  function renderStats() {
    var wares = {};
    state.items.forEach(function (d) {
      String(d.wares || '').split(/[、,，／/]/).forEach(function (w) {
        w = w.trim(); if (w) wares[w] = 1;
      });
    });
    var audited = state.items.filter(function (d) { return d.status === '审定'; }).length;
    $('#stats').innerHTML =
      '<div class="stat"><b>' + state.items.length + '</b><span>纹样单元</span></div>' +
      '<div class="stat"><b>' + Object.keys(GROUPS).length + '</b><span>分组 · ' + allCats().length + ' 类别</span></div>' +
      '<div class="stat"><b>' + Object.keys(wares).length + '</b><span>关联器类</span></div>' +
      '<div class="stat"><b>' + audited + '</b><span>已审定 · 待校订 ' + (state.items.length - audited) + '</span></div>';
  }

  function renderGrid() {
    var list = filtered();
    if (state.sort === 'name') list = list.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'zh'); });
    if (state.sort === 'cat') list = list.slice().sort(function (a, b) {
      return (a.cat || '').localeCompare(b.cat || '', 'zh') || a.name.localeCompare(b.name, 'zh');
    });
    if (state.sort === 'id') list = list.slice().sort(function (a, b) { return a.id.localeCompare(b.id); });

    $('#grid').innerHTML = list.map(function (d) {
      return '<article class="card" data-id="' + esc(d.id) + '">' +
        '<div class="thumb"><img src="' + esc(d.img || PH) + '" alt="' + esc(d.name) + '" loading="lazy" onerror="this.src=window.__ZG_PH"></div>' +
        '<div class="info">' +
          '<h3>' + esc(d.name) + '<span class="cat">' + esc(d.cat) + '</span></h3>' +
          '<p>' + esc(d.desc) + '</p>' +
          '<div class="tag-row">' +
            '<span class="tag">' + esc(d.id) + '</span>' +
            '<span class="tag">' + esc(d.era) + '</span>' +
            '<span class="tag">' + esc(d.method) + '</span>' +
          '</div>' +
        '</div></article>';
    }).join('');

    $('#empty').hidden = list.length > 0;
  }

  function render() { renderFilters(); renderStats(); renderGrid(); }

  /* ---------------- 详情 ---------------- */
  function metaRow(k, v) {
    return '<tr><td>' + k + '</td><td>' + (v || '—') + '</td></tr>';
  }

  function openDetail(id) {
    var d = state.items.find(function (x) { return x.id === id; });
    if (!d) return;
    state.current = d;
    state.pendingImg = null;

    $('#m-title').textContent = d.name + ' · ' + d.id;
    $('#m-sub').textContent = (d.alias ? '别名：' + d.alias + '　' : '') + (GROUPS[d.group] || '') + '　' + d.era;
    var st = d.status || '候选';
    var badge = $('#m-status');
    badge.textContent = st;
    badge.className = 'status ' + (STATUS_CLASS[st] || '');

    $('#m-img').src = d.img;
    $('#m-img').alt = d.name;

    $('#m-meta').innerHTML = '<table>' +
      metaRow('编号', esc(d.id)) +
      metaRow('别名', esc(d.alias)) +
      metaRow('类别', esc(d.cat)) +
      metaRow('时期', esc(d.era)) +
      metaRow('施纹技法', esc(d.method)) +
      metaRow('常见位置', esc(d.pos)) +
      metaRow('器类分布', esc(d.wares)) +
      metaRow('构成描述', esc(d.desc)) +
      metaRow('源流寓意', esc(d.meaning)) +
      metaRow('结构 · 工艺', esc(d.structure) + '　' + esc(d.tech)) +
      metaRow('尺寸 · 周期', esc(d.unit) + ' mm　／　' + esc(d.rperiod) + ' mm') +
      '</table>';

    $('#m-elements').innerHTML = (d.elements || []).map(function (e) {
      return '<span class="el">' + esc(e) + '</span>';
    }).join('');

    $('#m-src').innerHTML = '<b>数据来源：</b>' + esc(d.src) +
      '<br><b>最近更新：</b>' + esc(d.updated || '—');

    setMode('view');
    $('#modal').classList.add('on');
    document.body.style.overflow = 'hidden';
  }

  function setMode(mode) {
    state.mode = mode;
    var editing = mode === 'edit';
    $('#view-pane').hidden = editing;
    $('#edit-pane').hidden = !editing;
    $('#edit-foot').hidden = !editing;
  }

  function closeModal() {
    $('#modal').classList.remove('on');
    document.body.style.overflow = '';
    state.current = null;
    state.pendingImg = null;
  }

  /* ---------------- 编辑 ---------------- */
  function fillSelect(sel, values, cur) {
    sel.innerHTML = values.map(function (v) {
      return '<option value="' + esc(v) + '">' + esc(v) + '</option>';
    }).join('');
    if (cur && values.indexOf(cur) === -1) {
      var o = document.createElement('option');
      o.value = cur; o.textContent = cur; sel.appendChild(o);
    }
    sel.value = cur || values[0];
  }

  function enterEdit(rec) {
    var d = rec || null;
    state.pendingImg = null;

    $('#e-name').value = d ? d.name : '';
    $('#e-alias').value = d ? (d.alias || '') : '';
    $('#e-cat').value = d ? (d.cat || '') : '几何类';
    $('#e-era').value = d ? (d.era || '') : '当代';
    $('#e-method').value = d ? (d.method || '') : '';
    $('#e-pos').value = d ? (d.pos || '') : '';
    $('#e-wares').value = d ? (d.wares || '') : '';
    $('#e-unit').value = d ? (d.unit || '') : '';
    $('#e-rperiod').value = d ? (d.rperiod || '') : '';
    $('#e-desc').value = d ? (d.desc || '') : '';
    $('#e-meaning').value = d ? (d.meaning || '') : '';
    $('#e-elements').value = d ? (d.elements || []).join('、') : '';
    $('#e-src').value = d ? (d.src || '') : '';
    $('#e-imgpath').value = d ? (d.img || '') : '';
    $('#e-img').src = d ? d.img : '';

    fillSelect($('#e-group'), Object.keys(GROUPS), d ? d.group : 'A');
    $('#e-group').innerHTML = Object.keys(GROUPS).map(function (k) {
      return '<option value="' + k + '">' + k + ' · ' + GROUPS[k] + '</option>';
    }).join('');
    $('#e-group').value = d ? d.group : 'A';

    fillSelect($('#e-structure'), allStructs(), d ? d.structure : allStructs()[0]);
    fillSelect($('#e-tech'), allTechs(), d ? d.tech : allTechs()[0]);
    fillSelect($('#e-status'), STATUS, d ? (d.status || '候选') : '候选');

    $('#cat-list').innerHTML = allCats().map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');
    $('#era-list').innerHTML = allEras().map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');

    $('#btn-del').hidden = !d;
    if (!d) {
      $('#m-title').textContent = '新增纹样';
      $('#m-sub').textContent = '编号将自动分配：' + nextId($('#e-group').value);
      $('#m-status').textContent = '新建';
      $('#m-status').className = 'status';
      $('#m-img').src = '';
      $('#e-img').removeAttribute('src');
      $('#modal').classList.add('on');
      document.body.style.overflow = 'hidden';
    } else {
      $('#m-title').textContent = d.name + ' · ' + d.id;
    }
    setMode('edit');
  }

  function saveEdit() {
    var name = $('#e-name').value.trim();
    if (!name) { toast('请填写名称'); $('#e-name').focus(); return; }

    var data = {
      name: name,
      alias: $('#e-alias').value.trim(),
      cat: $('#e-cat').value.trim() || '未分类',
      group: $('#e-group').value,
      era: $('#e-era').value.trim() || '未定',
      method: $('#e-method').value.trim(),
      pos: $('#e-pos').value.trim(),
      wares: $('#e-wares').value.trim(),
      structure: $('#e-structure').value,
      tech: $('#e-tech').value,
      unit: $('#e-unit').value.trim() || '—',
      rperiod: $('#e-rperiod').value.trim() || '—',
      status: $('#e-status').value,
      desc: $('#e-desc').value.trim(),
      meaning: $('#e-meaning').value.trim(),
      elements: $('#e-elements').value.split(/[、,，;；]/).map(function (s) { return s.trim(); }).filter(Boolean),
      src: $('#e-src').value.trim(),
      updated: today()
    };
    if (state.pendingImg) data.img = state.pendingImg;
    else {
      var p = $('#e-imgpath').value.trim();
      if (p && p !== '(本地上传)') data.img = p;
    }

    if (state.current) {
      Object.assign(state.current, data);
      toast('已保存 ' + state.current.id);
      persist(); render();
      openDetail(state.current.id);
    } else {
      data.id = nextId(data.group);
      data.img = data.img || '';
      data.img0 = '';
      state.items.unshift(data);
      persist(); render();
      toast('已新增 ' + data.id);
      openDetail(data.id);
    }
  }

  function removeCurrent() {
    var d = state.current;
    if (!d) return;
    if (!confirm('确定删除「' + d.name + '」（' + d.id + '）？此操作不可撤销。')) return;
    state.items = state.items.filter(function (x) { return x.id !== d.id; });
    persist(); render(); closeModal();
    toast('已删除 ' + d.id);
  }

  /* ---------------- 图片上传 ---------------- */
  function handleUpload(file) {
    var reader = new FileReader();
    reader.onload = function (e) {
      var img = new Image();
      img.onload = function () {
        var max = 640;
        var scale = Math.min(1, max / Math.max(img.width, img.height));
        var w = Math.round(img.width * scale), h = Math.round(img.height * scale);
        var c = document.createElement('canvas');
        c.width = w; c.height = h;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#F4EEE4';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        state.pendingImg = c.toDataURL('image/jpeg', 0.82);
        $('#e-img').src = state.pendingImg;
        $('#e-imgpath').value = '(本地上传)';
        toast('图片已就绪，保存后生效');
      };
      img.onerror = function () { toast('这张图打不开，换一张试试'); };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  /* ---------------- 导入导出 ---------------- */
  function download(name, text, mime) {
    var blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1200);
  }
  function stamp() { return today().replace(/-/g, ''); }

  function exportJSON() {
    download('zhegou-patterns-' + stamp() + '.json',
      JSON.stringify({ version: 'v0.2', exported: today(), items: state.items }, null, 2),
      'application/json');
    toast('已导出 JSON');
  }

  function csvCell(v) {
    return '"' + String(v == null ? '' : (Array.isArray(v) ? v.join('、') : v)).replace(/"/g, '""') + '"';
  }
  function exportCSV() {
    var cols = [['id', '编号'], ['name', '名称'], ['alias', '别名'], ['group', '分组'],
      ['cat', '类别'], ['era', '时期'], ['method', '施纹技法'], ['pos', '常见位置'],
      ['wares', '器类分布'], ['structure', '结构形式'], ['tech', '工艺成因'],
      ['unit', '单元尺寸mm'], ['rperiod', '重复周期mm'], ['status', '审定状态'],
      ['desc', '构成描述'], ['meaning', '源流寓意'], ['elements', '设计元素'],
      ['src', '数据来源'], ['img', '图片'], ['updated', '更新时间']];
    var lines = [cols.map(function (c) { return csvCell(c[1]); }).join(',')];
    state.items.forEach(function (d) {
      lines.push(cols.map(function (c) { return csvCell(d[c[0]]); }).join(','));
    });
    download('zhegou-patterns-' + stamp() + '.csv', '\ufeff' + lines.join('\r\n'), 'text/csv;charset=utf-8');
    toast('已导出 CSV');
  }

  function sqlStr(v) {
    if (v == null || v === '') return 'NULL';
    if (Array.isArray(v)) v = v.join('、');
    return "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
  }
  function exportSQL() {
    var out = [
      '-- 泗水柘沟陶器纹样数据库 · 母题库',
      '-- 导出时间：' + today() + '，共 ' + state.items.length + ' 条',
      '',
      'CREATE TABLE IF NOT EXISTS pattern (',
      '  id           VARCHAR(16)  NOT NULL PRIMARY KEY,',
      '  name         VARCHAR(64)  NOT NULL,',
      '  alias        VARCHAR(64),',
      '  group_code   CHAR(1)      NOT NULL,',
      '  category     VARCHAR(32),',
      '  era          VARCHAR(32),',
      '  method       VARCHAR(64),',
      '  position     VARCHAR(64),',
      '  wares        VARCHAR(128),',
      '  structure    VARCHAR(32),',
      '  tech         VARCHAR(32),',
      '  unit         VARCHAR(24),',
      '  rperiod      VARCHAR(16),',
      '  status       VARCHAR(8)   NOT NULL DEFAULT \'候选\',',
      '  description  TEXT,',
      '  meaning      TEXT,',
      '  elements     VARCHAR(255),',
      '  source       VARCHAR(255),',
      '  img          VARCHAR(128),',
      '  updated      DATE',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;',
      ''
    ];
    state.items.forEach(function (d) {
      out.push('INSERT INTO pattern (id,name,alias,group_code,category,era,method,position,wares,structure,tech,unit,rperiod,status,description,meaning,elements,source,img,updated) VALUES (' +
        [d.id, d.name, d.alias, d.group, d.cat, d.era, d.method, d.pos, d.wares, d.structure,
         d.tech, d.unit, d.rperiod, d.status, d.desc, d.meaning,
         (d.elements || []).join('、'), d.src, d.img, d.updated].map(sqlStr).join(', ') + ');');
    });
    download('zhegou-patterns-' + stamp() + '.sql', out.join('\n'), 'text/plain;charset=utf-8');
    toast('已导出 SQL');
  }

  function importJSON(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(reader.result);
        var items = Array.isArray(data) ? data : (data.items || []);
        items = items.filter(function (x) { return x && x.id && x.name; });
        if (!items.length) { toast('文件里没有可导入的纹样'); return; }
        if (!confirm('导入 ' + items.length + ' 条，同编号将覆盖。继续？')) return;
        items.forEach(function (it) {
          var i = state.items.findIndex(function (x) { return x.id === it.id; });
          if (i > -1) state.items[i] = Object.assign({}, state.items[i], it);
          else state.items.push(it);
        });
        persist(); render();
        toast('已导入 ' + items.length + ' 条');
      } catch (e) { toast('JSON 解析失败：' + e.message); }
    };
    reader.readAsText(file, 'utf-8');
  }

  /* ---------------- 事件 ---------------- */
  function bind() {
    /* 导航行已移除，页面只剩纹样库单视图 */

    $('#q').addEventListener('input', function (e) { state.q = e.target.value; renderGrid(); });
    $('#f-group').addEventListener('change', function (e) { state.group = e.target.value; renderGrid(); });
    $('#f-cat').addEventListener('change', function (e) { state.cat = e.target.value; renderGrid(); });
    $('#f-era').addEventListener('change', function (e) { state.era = e.target.value; renderGrid(); });
    $('#sort').addEventListener('change', function (e) { state.sort = e.target.value; renderGrid(); });

    $('#grid').addEventListener('click', function (e) {
      var card = e.target.closest('.card');
      if (card) openDetail(card.dataset.id);
    });

    $('#btn-new').addEventListener('click', function () { state.current = null; enterEdit(null); });
    $('#btn-close').addEventListener('click', closeModal);
    $('#btn-edit').addEventListener('click', function () { enterEdit(state.current); });
    $('#btn-cancel').addEventListener('click', function () {
      if (state.current) openDetail(state.current.id); else closeModal();
    });
    $('#btn-save').addEventListener('click', saveEdit);
    $('#btn-del').addEventListener('click', removeCurrent);
    $('#modal').addEventListener('click', function (e) { if (e.target.id === 'modal') closeModal(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && $('#modal').classList.contains('on')) closeModal();
    });

    $('#btn-download').addEventListener('click', function () {
      var d = state.current;
      if (!d) return;
      var a = document.createElement('a');
      a.href = d.img; a.download = d.id + '.png'; a.click();
    });

    $('#btn-upload').addEventListener('click', function () { $('#file-img').click(); });
    $('#file-img').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) handleUpload(f);
      e.target.value = '';
    });
    $('#btn-reset-img').addEventListener('click', function () {
      var d = state.current;
      state.pendingImg = null;
      var original = d ? (d.img0 || d.img) : '';
      $('#e-imgpath').value = original;
      $('#e-img').src = original;
      toast('已恢复默认图');
    });

    $('#btn-json').addEventListener('click', exportJSON);
    $('#btn-csv').addEventListener('click', exportCSV);
    $('#btn-sql').addEventListener('click', exportSQL);
    $('#btn-import').addEventListener('click', function () { $('#file').click(); });
    $('#file').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) importJSON(f);
      e.target.value = '';
    });
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    window.__ZG_PH = PH;
    state.items = load() || seed();
    if (!load()) persist();
    bind();
    render();
    if (!storageOK) toast('本机存储不可用，改动不会保存，请及时导出 JSON');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
