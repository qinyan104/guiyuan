function serializeInlineScriptValue(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

import type { ThemeMode } from './exportTheme'

export function buildEmbeddedScript(dataJson: string, isEncrypted: boolean, defaultTheme: ThemeMode = 'paper'): string {
  const plainData = isEncrypted ? 'null' : serializeInlineScriptValue(dataJson)
  const encryptedBlob = isEncrypted ? serializeInlineScriptValue(JSON.parse(dataJson)) : 'null'

  return `
(function() {
  'use strict';

  var DATA_JSON = ${plainData};
  var ENCRYPTED_BLOB = ${encryptedBlob};

  // --- Base64 helpers ---
  function base64ToArrayBuffer(base64) {
    var binary = atob(base64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  // --- AES Decryption ---
  async function decryptPayload(blob, password) {
    var encoder = new TextEncoder();
    var salt = base64ToArrayBuffer(blob.salt);
    var iv = base64ToArrayBuffer(blob.iv);
    var data = base64ToArrayBuffer(blob.data);

    var keyMaterial = await crypto.subtle.importKey(
      'raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']
    );
    var key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: salt, iterations: 100000, hash: 'SHA-256' },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    var decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv },
      key,
      data
    );
    return new TextDecoder().decode(decrypted);
  }

  // --- Relationship lookup ---
  function getRelationships(personId, families) {
    var parents = [], spouses = [], children = [];
    var keys = Object.keys(families);
    for (var i = 0; i < keys.length; i++) {
      var f = families[keys[i]];
      if (f.children && f.children.indexOf(personId) !== -1) {
        parents = parents.concat(f.adults || []);
      }
      if (f.adults && f.adults.indexOf(personId) !== -1) {
        spouses = spouses.concat((f.adults || []).filter(function(id) { return id !== personId; }));
        children = children.concat(f.children || []);
      }
    }
    return { parents: parents, spouses: spouses, children: children };
  }

  // --- Detail panel ---
  function showDetail(personId, data) {
    var person = data.publication.people[personId];
    if (!person) return;
    var rels = getRelationships(personId, data.publication.families);
    var panel = document.getElementById('detail-panel');
    var content = document.getElementById('detail-content');
    var html = '';

    function personChip(p, id) {
      var cls = p.gender === 'male' ? 'gm' : p.gender === 'female' ? 'gf' : '';
      return '<button class="rel-item ' + cls + '" data-pid="' + escapeAttr(id) + '"><span class="rel-avatar">' + escapeHtml(p.name ? p.name.charAt(0) : '?') + '</span><span class="rel-name">' + escapeHtml(p.name) + '</span></button>';
    }

    html += '<div class="detail-body"><div class="detail-left">';
    html += '<div class="detail-profile">';
    if (person.avatarUrl && person.avatarUrl.startsWith('data:')) {
      html += '<img class="detail-avatar" src="' + escapeAttr(person.avatarUrl) + '" alt="' + escapeAttr(person.name) + '">';
    } else {
      html += '<div class="detail-avatar detail-avatar--empty">' + escapeHtml(person.name ? person.name.charAt(0) : '?') + '</div>';
    }
    html += '<div class="detail-name">' + escapeHtml(person.name) + '</div><div class="detail-tags">';
    html += '<span>' + (person.gender === 'male' ? '男' : person.gender === 'female' ? '女' : '未知') + '</span>';
    html += '<span class="' + (person.deceased ? 'deceased' : 'alive') + '">' + (person.deceased ? '已故' : '在世') + '</span>';
    html += '</div></div>';
    html += '</div><div class="detail-right">';

    function formatDateWithCalendar(text, year, cal) {
      if (!text) return year ? String(year) + '年' : '';
      var suffix = '';
      if (cal === 'lunar' && text.indexOf('农历') === -1 && text.indexOf('阴历') === -1) {
        suffix = ' (农历)';
      } else if (cal === 'solar') {
        suffix = ' (公历)';
      }
      if (year && !/\\d{3,4}/.test(text)) {
        return text + ' (约公历 ' + year + ' 年)' + suffix;
      }
      return text + suffix;
    }

    var lifeDetails = [];
    if (person.birth || person.birthYear) {
      lifeDetails.push({ label: '生年', value: formatDateWithCalendar(person.birth, person.birthYear, person.birthCalendar) });
    }
    if (person.death || person.deathYear) {
      lifeDetails.push({ label: '卒年', value: formatDateWithCalendar(person.death, person.deathYear, person.deathCalendar) });
    }
    if (person.age) lifeDetails.push({ label: person.death ? '享年' : '年龄', value: person.age });

    var extraDetails = [];
    if (person.clan) extraDetails.push({ label: '世系', value: person.clan });
    if (person.titleName) extraDetails.push({ label: '称号', value: person.titleName });
    if (person.note) extraDetails.push({ label: '注记', value: person.note });

    function appendDetailGroup(title, details) {
      if (!details.length) return;
      html += '<div class="detail-group"><div class="detail-group-title">' + title + '</div>';
      html += '<div class="detail-fields">';
      for (var i = 0; i < details.length; i++) {
        html += '<div class="detail-field"><span class="detail-label">' + escapeHtml(details[i].label) + '</span><span class="detail-value">' + escapeHtml(details[i].value) + '</span></div>';
      }
      html += '</div>';
      html += '</div>';
    }

    appendDetailGroup('生卒信息', lifeDetails);
    appendDetailGroup('补充信息', extraDetails);

    // Relationships
    var relHtml = '';
    if (rels.parents.length > 0) {
      relHtml += '<div class="rel-group"><span class="rel-label">父母</span><div class="rel-body">';
      for (var j = 0; j < rels.parents.length; j++) {
        var pp = data.publication.people[rels.parents[j]];
        if (pp) relHtml += personChip(pp, rels.parents[j]);
      }
      relHtml += '</div></div>';
    }
    if (rels.spouses.length > 0) {
      relHtml += '<div class="rel-group"><span class="rel-label">配偶</span><div class="rel-body">';
      for (var k = 0; k < rels.spouses.length; k++) {
        var sp = data.publication.people[rels.spouses[k]];
        if (sp) relHtml += personChip(sp, rels.spouses[k]);
      }
      relHtml += '</div></div>';
    }
    if (rels.children.length > 0) {
      relHtml += '<div class="rel-group"><span class="rel-label">子女</span><div class="rel-body">';
      for (var m = 0; m < rels.children.length; m++) {
        var cp = data.publication.people[rels.children[m]];
        if (cp) relHtml += personChip(cp, rels.children[m]);
      }
      relHtml += '</div></div>';
    }
    if (relHtml) {
      html += '<div class="detail-group"><div class="detail-group-title">亲属关系</div><div class="detail-relations">' + relHtml + '</div></div>';
    }

    html += '</div></div>';

    content.innerHTML = html;
    panel.classList.add('visible');

    // Click on relationship items
    var relItems = content.querySelectorAll('.rel-item');
    for (var n = 0; n < relItems.length; n++) {
      relItems[n].addEventListener('click', function() {
        showDetail(this.getAttribute('data-pid'), data);
      });
    }
  }

  function hideDetail() {
    document.getElementById('detail-panel').classList.remove('visible');
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function escapeAttr(str) {
    return escapeHtml(str).replace(/'/g, '&#39;');
  }

  function renderPublicationMetadata(data) {
    var pub = data.publication || {};
    var info = pub.info || {};
    var parts = [];
    if (pub.title) parts.push('<h1>' + escapeHtml(pub.title) + '</h1>');
    if (pub.subtitle) parts.push('<h2>' + escapeHtml(pub.subtitle) + '</h2>');

    var infoItems = [];
    if (info.description) infoItems.push('<p class="info-desc">' + escapeHtml(info.description) + '</p>');
    if (info.ancestralOrigin) infoItems.push('<span class="info-tag">郡望/祖籍：' + escapeHtml(info.ancestralOrigin) + '</span>');
    if (info.hallName) infoItems.push('<span class="info-tag">堂号：' + escapeHtml(info.hallName) + '</span>');
    if (info.familyMotto) infoItems.push('<span class="info-tag">族训：' + escapeHtml(info.familyMotto) + '</span>');
    if (infoItems.length) parts.push('<div class="pub-info">' + infoItems.join('') + '</div>');
    var headerContent = document.getElementById('pub-header-content');
    if (headerContent) {
      headerContent.innerHTML = parts.join('');
    }

    var people = Object.values(pub.people || {});
    var deceased = people.filter(function(person) { return Boolean(person.deceased || person.death); }).length;
    var stats = ['共 ' + people.length + ' 人'];
    if (people.length - deceased > 0) stats.push('在世 ' + (people.length - deceased) + ' 人');
    if (deceased > 0) stats.push('已故 ' + deceased + ' 人');
    var statsEl = document.getElementById('pub-stats');
    if (statsEl) {
      statsEl.textContent = stats.join(' · ');
    }
    document.title = (pub.title || '未命名') + ' - 族谱分享';
  }

  // --- Pan / Zoom ---
  function setupInteraction(viewport, camera) {
    var zoom = 1, panX = 0, panY = 0;
    var svg = camera.querySelector('svg');
    var vb = svg ? svg.getAttribute('viewBox') : null;
    var vbW = 0, vbH = 0;
    if (vb) {
      var parts = vb.split(/[\\s,]+/);
      vbW = parseFloat(parts[2]) || 0;
      vbH = parseFloat(parts[3]) || 0;
    }

    function updateTransform() {
      camera.style.transform = 'translate(' + panX + 'px,' + panY + 'px)';
      if (svg && vbW > 0 && vbH > 0) {
        svg.setAttribute('width', (vbW * zoom).toFixed(2));
        svg.setAttribute('height', (vbH * zoom).toFixed(2));
      }
    }

    function fitToView() {
      var vw = viewport.clientWidth;
      var vh = viewport.clientHeight;
      if (vbW > 0 && vbH > 0) {
        zoom = Math.min(vw / vbW, vh / vbH) * 0.92;
        panX = (vw - vbW * zoom) / 2;
        panY = (vh - vbH * zoom) / 2;
      }
      updateTransform();
    }

    function zoomAt(targetZoom, cx, cy) {
      var nextZoom = Math.min(5, Math.max(0.1, targetZoom));
      panX = cx - (cx - panX) * (nextZoom / zoom);
      panY = cy - (cy - panY) * (nextZoom / zoom);
      zoom = nextZoom;
      updateTransform();
    }

    function focusPersonCard(personId) {
      try {
        var safeId = String(personId).replace(/\\\\/g, '\\\\\\\\').replace(/"/g, '\\\\"');
        var card = camera.querySelector('[data-person-id="' + safeId + '"]');
        if (!card) return;
        var bbox = card.getBBox();
        var cardCenterX = bbox.x + bbox.width / 2;
        var cardCenterY = bbox.y + bbox.height / 2;
        var targetZoom = Math.max(zoom, 1.15);
        zoom = Math.min(5, targetZoom);
        panX = viewport.clientWidth / 2 - cardCenterX * zoom;
        panY = viewport.clientHeight / 2 - cardCenterY * zoom;
        updateTransform();
      } catch (e) {}
    }

    fitToView();

    var zoomInBtn = document.getElementById('zoom-in-btn');
    var zoomOutBtn = document.getElementById('zoom-out-btn');
    var zoomResetBtn = document.getElementById('zoom-reset-btn');
    if (zoomInBtn) {
      zoomInBtn.addEventListener('click', function() {
        zoomAt(zoom * 1.25, viewport.clientWidth / 2, viewport.clientHeight / 2);
      });
    }
    if (zoomOutBtn) {
      zoomOutBtn.addEventListener('click', function() {
        zoomAt(zoom * 0.8, viewport.clientWidth / 2, viewport.clientHeight / 2);
      });
    }
    if (zoomResetBtn) {
      zoomResetBtn.addEventListener('click', fitToView);
    }

    // Mouse wheel zoom
    viewport.addEventListener('wheel', function(e) {
      e.preventDefault();
      var delta = e.deltaY > 0 ? 0.9 : 1.1;
      var rect = viewport.getBoundingClientRect();
      zoomAt(zoom * delta, e.clientX - rect.left, e.clientY - rect.top);
    }, { passive: false });

    // Pointer drag (disabled during 2-finger pinch)
    var dragging = false, pinching = false, startX, startY, startPanX, startPanY;
    viewport.addEventListener('pointerdown', function(e) {
      if (pinching || e.target.closest('.person-card') || e.target.closest('#zoom-controls')) return;
      dragging = true;
      startX = e.clientX; startY = e.clientY;
      startPanX = panX; startPanY = panY;
      viewport.setPointerCapture(e.pointerId);
    });
    viewport.addEventListener('pointermove', function(e) {
      if (!dragging || pinching) return;
      panX = startPanX + (e.clientX - startX);
      panY = startPanY + (e.clientY - startY);
      updateTransform();
    });
    viewport.addEventListener('pointerup', function() { dragging = false; });
    viewport.addEventListener('pointercancel', function() { dragging = false; });

    // Touch pinch centered at midpoint
    var lastTouchDist = 0;
    viewport.addEventListener('touchstart', function(e) {
      if (e.touches.length === 2) {
        pinching = true;
        dragging = false;
        lastTouchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
      }
    });
    viewport.addEventListener('touchmove', function(e) {
      if (e.touches.length === 2 && lastTouchDist > 0) {
        e.preventDefault();
        var dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        var rect = viewport.getBoundingClientRect();
        var midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
        var midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
        zoomAt(zoom * (dist / lastTouchDist), midX, midY);
        lastTouchDist = dist;
      }
    }, { passive: false });
    viewport.addEventListener('touchend', function(e) {
      if (e.touches.length < 2) {
        pinching = false;
        lastTouchDist = 0;
      }
    });

    // Double-tap to zoom on a person card
    var lastTapTime = 0;
    camera.addEventListener('click', function(e) {
      var card = e.target.closest('[data-person-id]');
      if (!card) return;
      var now = Date.now();
      if (now - lastTapTime < 350) {
        e.preventDefault();
        e.stopPropagation();
        focusPersonCard(card.getAttribute('data-person-id'));
      }
      lastTapTime = now;
    });

    return { focusPersonCard: focusPersonCard, fitToView: fitToView };
  }

  // --- Card click ---
  function setupCardClick(viewport, data) {
    viewport.addEventListener('click', function(e) {
      var card = e.target.closest('.person-card');
      if (!card) return;
      var personId = card.getAttribute('data-person-id');
      if (personId) showDetail(personId, data);
    });
  }

  // --- Close panel ---
  function setupClosePanel() {
    var panel = document.getElementById('detail-panel');
    document.getElementById('detail-close').addEventListener('click', hideDetail);
    panel.addEventListener('click', function(e) {
      if (e.target === panel) hideDetail();
    });
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') hideDetail();
    });
  }

  // --- Header toggle ---
  function setupHeaderToggle() {
    var btn = document.getElementById('header-toggle');
    var header = document.getElementById('pub-header');
    if (!btn || !header) return;
    btn.addEventListener('click', function() {
      header.classList.toggle('collapsed');
      btn.textContent = header.classList.contains('collapsed') ? '展开' : '收起';
    });
  }

  // --- Theme switcher ---
  function setupThemeSwitcher(initialTheme) {
    var themeBtn = document.getElementById('theme-btn');
    var themeMenu = document.getElementById('theme-menu');
    var nameEl = document.getElementById('current-theme-name');
    var dotEl = document.getElementById('current-theme-dot');
    var THEME_NAMES = {
      paper: '经典 · 宣纸',
      slate: '素白 · 黛蓝',
      pure: '纸白 · 徽墨',
      pine: '宣白 · 松绿',
      dark: '玄墨 · 霁蓝'
    };

    function applyTheme(themeId) {
      if (!THEME_NAMES[themeId]) {
        themeId = THEME_NAMES[initialTheme] ? initialTheme : 'paper';
      }
      document.documentElement.setAttribute('data-theme', themeId);
      var svg = document.querySelector('#tree-camera svg');
      if (svg) {
        svg.setAttribute('data-theme', themeId);
        svg.setAttribute('class', 'publication-svg theme-' + themeId);
      }
      if (nameEl) nameEl.textContent = THEME_NAMES[themeId] || '配色';
      var option = document.querySelector('.theme-option[data-theme-id="' + themeId + '"]');
      if (dotEl && option) {
        var optDot = option.querySelector('.theme-dot');
        if (optDot) dotEl.style.background = optDot.style.background;
      }
      document.querySelectorAll('.theme-option').forEach(function(btn) {
        if (btn.getAttribute('data-theme-id') === themeId) {
          btn.classList.add('active');
        } else {
          btn.classList.remove('active');
        }
      });
      try {
        localStorage.setItem('guiyuan:share-theme', themeId);
      } catch (e) {}
    }

    var saved = null;
    try {
      saved = localStorage.getItem('guiyuan:share-theme');
    } catch (e) {}
    applyTheme(saved || initialTheme || 'paper');

    if (themeBtn && themeMenu) {
      themeBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        themeMenu.classList.toggle('show');
      });
      document.addEventListener('click', function() {
        themeMenu.classList.remove('show');
      });
      document.querySelectorAll('.theme-option').forEach(function(btn) {
        btn.addEventListener('click', function(e) {
          e.stopPropagation();
          var tid = btn.getAttribute('data-theme-id');
          applyTheme(tid);
          themeMenu.classList.remove('show');
        });
      });
    }
  }

  // --- Generation directory ---
  function renderDirectory(data) {
    var container = document.getElementById('directory-content');
    if (!container) return;
    var pub = data.publication || {};
    var people = pub.people || {};
    var families = pub.families || {};

    var childSet = {};
    Object.keys(families).forEach(function(fid) {
      var f = families[fid];
      (f.children || []).forEach(function(cid) { childSet[cid] = true; });
    });

    var genMap = {};
    var queue = [];
    var focusFam = pub.focusFamilyId && families[pub.focusFamilyId];
    if (focusFam && focusFam.adults) {
      focusFam.adults.forEach(function(aid) {
        if (people[aid]) { genMap[aid] = 1; queue.push(aid); }
      });
    } else {
      Object.keys(people).forEach(function(pid) {
        if (!childSet[pid]) { genMap[pid] = 1; queue.push(pid); }
      });
    }

    var idx = 0;
    while (idx < queue.length) {
      var pid = queue[idx++];
      var gen = genMap[pid];
      Object.keys(families).forEach(function(fid) {
        var f = families[fid];
        if (f.adults && f.adults.indexOf(pid) !== -1) {
          f.adults.forEach(function(spId) {
            if (people[spId] && !genMap[spId]) {
              genMap[spId] = gen;
              queue.push(spId);
            }
          });
          (f.children || []).forEach(function(cid) {
            if (people[cid] && !genMap[cid]) {
              genMap[cid] = gen + 1;
              queue.push(cid);
            }
          });
        }
      });
    }

    var groups = {};
    var others = [];
    Object.keys(people).forEach(function(pid) {
      var p = people[pid];
      var g = genMap[pid];
      if (g) {
        if (!groups[g]) groups[g] = [];
        groups[g].push(p);
      } else {
        others.push(p);
      }
    });

    var html = '';
    var genKeys = Object.keys(groups).map(Number).sort(function(a, b) { return a - b; });
    genKeys.forEach(function(g) {
      html += '<div class="dir-gen-group"><div class="dir-gen-title"><span>第 ' + g + ' 世</span><span>' + groups[g].length + ' 人</span></div><div class="dir-grid">';
      groups[g].forEach(function(p) {
        var life = [p.birth || (p.birthYear ? p.birthYear + '年' : ''), p.death || (p.deathYear ? p.deathYear + '年' : '')].filter(Boolean).join(' — ');
        html += '<button type="button" class="dir-person-btn" data-pid="' + escapeAttr(p.id) + '">';
        html += '<span class="dir-person-top"><span>' + escapeHtml(p.name) + '</span><span class="search-result-meta">' + (p.deceased ? '已故' : '在世') + '</span></span>';
        if (life || p.titleName) {
          html += '<span class="dir-person-dates">' + escapeHtml([p.titleName, life].filter(Boolean).join(' · ')) + '</span>';
        }
        html += '</button>';
      });
      html += '</div></div>';
    });
    if (others.length) {
      html += '<div class="dir-gen-group"><div class="dir-gen-title"><span>其他成员</span><span>' + others.length + ' 人</span></div><div class="dir-grid">';
      others.forEach(function(p) {
        html += '<button type="button" class="dir-person-btn" data-pid="' + escapeAttr(p.id) + '"><span class="dir-person-top"><span>' + escapeHtml(p.name) + '</span></span></button>';
      });
      html += '</div></div>';
    }
    container.innerHTML = html;
    container.querySelectorAll('.dir-person-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        showDetail(btn.getAttribute('data-pid'), data);
      });
    });
  }

  function setupViewSwitch(interaction) {
    var btnTree = document.getElementById('view-btn-tree');
    var btnDir = document.getElementById('view-btn-dir');
    var treeVp = document.getElementById('tree-viewport');
    var dirView = document.getElementById('directory-view');
    if (!btnTree || !btnDir || !treeVp || !dirView) return null;

    function setMode(mode) {
      if (mode === 'directory') {
        treeVp.style.display = 'none';
        dirView.style.display = 'block';
        btnTree.classList.remove('active');
        btnDir.classList.add('active');
      } else {
        dirView.style.display = 'none';
        treeVp.style.display = 'block';
        btnDir.classList.remove('active');
        btnTree.classList.add('active');
        if (interaction && interaction.fitToView) interaction.fitToView();
      }
    }

    btnTree.addEventListener('click', function() { setMode('tree'); });
    btnDir.addEventListener('click', function() { setMode('directory'); });
    return setMode;
  }

  function setupSearch(data, interaction, setMode) {
    var input = document.getElementById('share-search-input');
    var resultsEl = document.getElementById('share-search-results');
    if (!input || !resultsEl) return;
    var people = Object.values((data.publication && data.publication.people) || {});

    function renderResults(query) {
      var q = query.trim().toLowerCase();
      if (!q) {
        resultsEl.classList.remove('open');
        resultsEl.innerHTML = '';
        return;
      }
      var matches = people.filter(function(p) {
        return (p.name && p.name.toLowerCase().indexOf(q) !== -1) ||
          (p.titleName && p.titleName.toLowerCase().indexOf(q) !== -1) ||
          (p.clan && p.clan.toLowerCase().indexOf(q) !== -1);
      }).slice(0, 12);

      if (!matches.length) {
        resultsEl.innerHTML = '<div class="search-result-item"><span class="search-result-meta">未找到匹配人物</span></div>';
        resultsEl.classList.add('open');
        return;
      }

      resultsEl.innerHTML = matches.map(function(p) {
        var meta = [p.titleName, p.birth].filter(Boolean).join(' · ');
        return '<button type="button" class="search-result-item" data-pid="' + escapeAttr(p.id) + '"><span>' + escapeHtml(p.name) + '</span><span class="search-result-meta">' + escapeHtml(meta) + '</span></button>';
      }).join('');
      resultsEl.classList.add('open');

      resultsEl.querySelectorAll('.search-result-item[data-pid]').forEach(function(btn) {
        btn.addEventListener('click', function() {
          var pid = btn.getAttribute('data-pid');
          resultsEl.classList.remove('open');
          if (setMode) setMode('tree');
          if (interaction && interaction.focusPersonCard) interaction.focusPersonCard(pid);
          showDetail(pid, data);
        });
      });
    }

    input.addEventListener('input', function() { renderResults(input.value); });
    document.addEventListener('click', function(e) {
      if (!e.target.closest('#share-search-wrap')) resultsEl.classList.remove('open');
    });
  }

  function setupLayoutPanel(data, camera) {
    var btn = document.getElementById('layout-btn');
    var panel = document.getElementById('layout-panel');
    var closeBtn = document.getElementById('lp-close-btn');
    var resetBtn = document.getElementById('lp-reset-btn');
    var fontScaleInput = document.getElementById('lp-font-scale');
    var fontScaleVal = document.getElementById('lp-font-scale-val');
    var radiusInput = document.getElementById('lp-radius');
    var radiusVal = document.getElementById('lp-radius-val');
    var shadowInput = document.getElementById('lp-shadow');
    var shadowVal = document.getElementById('lp-shadow-val');
    var bgInput = document.getElementById('lp-bg-color');
    var bgClearBtn = document.getElementById('lp-bg-clear');
    if (!btn || !panel) return;

    var initialSettings = Object.assign({
      fontScale: 1,
      cardRadius: 24,
      cardShadowOpacity: 18,
      cardBackgroundColor: '',
      showCard: true,
      showBirth: true,
      showDeath: true,
      showAge: true,
      showNote: true,
      showStatus: true,
      showPhoto: true,
      showLineage: true
    }, data.settings || {});

    var state = Object.assign({}, initialSettings);
    var customBgActive = false;

    function syncInputs() {
      if (fontScaleInput) fontScaleInput.value = String(state.fontScale || 1);
      if (fontScaleVal) fontScaleVal.textContent = Number(state.fontScale || 1).toFixed(2) + 'x';
      if (radiusInput) radiusInput.value = String(state.cardRadius);
      if (radiusVal) radiusVal.textContent = state.cardRadius + 'px';
      if (shadowInput) shadowInput.value = String(state.cardShadowOpacity ?? 18);
      if (shadowVal) shadowVal.textContent = (state.cardShadowOpacity ?? 18) + '%';
      if (bgInput && state.cardBackgroundColor) bgInput.value = state.cardBackgroundColor;
      panel.querySelectorAll('[data-lp-toggle]').forEach(function(cb) {
        var key = cb.getAttribute('data-lp-toggle');
        cb.checked = state[key] !== false;
      });
    }

    function applyToSvg() {
      var svg = camera.querySelector('svg');
      if (!svg) return;

      svg.querySelectorAll('.person-card__panel').forEach(function(el) {
        el.setAttribute('rx', String(state.cardRadius));
        el.setAttribute('ry', String(state.cardRadius));
        el.style.display = state.showCard !== false ? '' : 'none';
      });

      var shadowFilter = svg.querySelector('#cardShadow feDropShadow');
      if (shadowFilter) {
        shadowFilter.setAttribute('flood-opacity', String((Number(state.cardShadowOpacity || 0) / 100).toFixed(2)));
      }

      var baseScale = Number(initialSettings.fontScale) || 1;
      var ratio = (Number(state.fontScale) || 1) / baseScale;
      svg.querySelectorAll('.person-card text').forEach(function(el) {
        var baseSize = el.getAttribute('data-base-font-size');
        if (!baseSize) {
          var computedSize = parseFloat(el.style.fontSize || el.getAttribute('font-size') || getComputedStyle(el).fontSize);
          if (computedSize > 0) {
            baseSize = String(computedSize);
            el.setAttribute('data-base-font-size', baseSize);
          }
        }
        if (baseSize) {
          el.style.fontSize = (parseFloat(baseSize) * ratio).toFixed(2) + 'px';
        }
      });

      if (customBgActive && state.cardBackgroundColor) {
        svg.style.setProperty('--card-panel-fill', state.cardBackgroundColor);
      } else {
        svg.style.removeProperty('--card-panel-fill');
      }

      function toggleSel(selector, visible) {
        svg.querySelectorAll(selector).forEach(function(el) {
          el.style.display = visible ? '' : 'none';
        });
      }

      toggleSel('.person-card__header, .person-card__divider, .person-card__accent-frame, .ou-decorations', state.showCard !== false);
      toggleSel('.person-card__status', state.showStatus !== false);
      toggleSel('.person-card__note, .person-card__note-pill', state.showNote !== false);
      toggleSel('.person-card__lineage-text, .person-card__lineage--compact', state.showLineage !== false);
      toggleSel('.person-card image, .person-card__seal, .person-card__seal-mark', state.showPhoto !== false);

      svg.querySelectorAll('.person-card__detail').forEach(function(el) {
        var txt = el.textContent || '';
        var show = true;
        if (txt.indexOf('生于') !== -1) show = state.showBirth !== false;
        else if (txt.indexOf('卒于') !== -1) show = state.showDeath !== false;
        else if (txt.indexOf('享年') !== -1 || txt.indexOf('今年') !== -1) show = state.showAge !== false;
        el.style.display = show ? '' : 'none';
        var prev = el.previousElementSibling;
        if (prev && prev.classList.contains('person-card__detail-band')) {
          prev.style.display = show ? '' : 'none';
        }
      });
    }

    btn.addEventListener('click', function() { panel.classList.toggle('open'); });
    if (closeBtn) closeBtn.addEventListener('click', function() { panel.classList.remove('open'); });
    if (resetBtn) {
      resetBtn.addEventListener('click', function() {
        state = Object.assign({}, initialSettings);
        customBgActive = false;
        syncInputs();
        applyToSvg();
      });
    }
    if (fontScaleInput) {
      fontScaleInput.addEventListener('input', function() {
        state.fontScale = Number(fontScaleInput.value);
        if (fontScaleVal) fontScaleVal.textContent = state.fontScale.toFixed(2) + 'x';
        applyToSvg();
      });
    }
    if (radiusInput) {
      radiusInput.addEventListener('input', function() {
        state.cardRadius = Number(radiusInput.value);
        if (radiusVal) radiusVal.textContent = state.cardRadius + 'px';
        applyToSvg();
      });
    }
    if (shadowInput) {
      shadowInput.addEventListener('input', function() {
        state.cardShadowOpacity = Number(shadowInput.value);
        if (shadowVal) shadowVal.textContent = state.cardShadowOpacity + '%';
        applyToSvg();
      });
    }
    if (bgInput) {
      bgInput.addEventListener('input', function() {
        state.cardBackgroundColor = bgInput.value;
        customBgActive = true;
        applyToSvg();
      });
    }
    if (bgClearBtn) {
      bgClearBtn.addEventListener('click', function() {
        customBgActive = false;
        applyToSvg();
      });
    }
    panel.querySelectorAll('[data-lp-toggle]').forEach(function(cb) {
      cb.addEventListener('change', function() {
        var key = cb.getAttribute('data-lp-toggle');
        state[key] = cb.checked;
        applyToSvg();
      });
    });

    syncInputs();
  }

  // --- Init ---
  function init(data) {
    var app = document.getElementById('app');
    var camera = document.getElementById('tree-camera');
    var viewport = document.getElementById('tree-viewport');

    renderPublicationMetadata(data);

    // Inject SVG
    camera.innerHTML = data.svgMarkup;

    // Show app
    app.style.display = 'flex';

    setupThemeSwitcher(data.defaultTheme || '${defaultTheme}');
    var interaction = setupInteraction(viewport, camera);
    setupLayoutPanel(data, camera);
    renderDirectory(data);
    var setMode = setupViewSwitch(interaction);
    setupSearch(data, interaction, setMode);
    setupCardClick(viewport, data);
    setupClosePanel();
    setupHeaderToggle();
  }

  // --- Entry ---
  if (${isEncrypted}) {
    // Encrypted mode
    var gate = document.getElementById('password-gate');
    gate.style.display = 'flex';
    document.getElementById('pwd-submit').addEventListener('click', async function() {
      var pwd = document.getElementById('pwd-input').value;
      var errEl = document.getElementById('pwd-error');
      if (!pwd) { errEl.textContent = '请输入密码'; return; }
      errEl.textContent = '解密中...';
      try {
        var json = await decryptPayload(ENCRYPTED_BLOB, pwd);
        var data = JSON.parse(json);
        gate.style.display = 'none';
        init(data);
      } catch (err) {
        errEl.textContent = '密码错误或文件已损坏';
      }
    });
    document.getElementById('pwd-input').addEventListener('keydown', function(e) {
      if (e.key === 'Enter') document.getElementById('pwd-submit').click();
    });
  } else {
    // Plain mode
    var data = JSON.parse(DATA_JSON);
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function() { init(data); });
    } else {
      init(data);
    }
  }
})();`
}
