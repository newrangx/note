/* 뉴랑 작업실 — 테마 토글 · 카테고리 필터 · 복사 버튼 */
(function () {
  'use strict';
  var root = document.documentElement;
  var THEME_KEY = 'nrj-theme';

  function syncThemeButtons(theme) {
    var dark = theme === 'dark';
    document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
      b.setAttribute('aria-pressed', dark ? 'true' : 'false');
      b.setAttribute('aria-label', dark ? '라이트 모드로 보기' : '다크 모드로 보기');
      b.setAttribute('title', dark ? '라이트 모드로 보기' : '다크 모드로 보기');
    });
  }
  function setTheme(theme) {
    root.dataset.theme = theme;
    try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
    syncThemeButtons(theme);
  }
  syncThemeButtons(root.dataset.theme || 'light');
  document.querySelectorAll('[data-theme-toggle]').forEach(function (b) {
    b.addEventListener('click', function () {
      setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
    });
  });

  /* 카테고리 필터 (메인 목록) */
  var cats = Array.prototype.slice.call(document.querySelectorAll('.cat[data-cat]'));
  if (cats.length) {
    var items = Array.prototype.slice.call(document.querySelectorAll('[data-post-cat]'));
    var empty = document.querySelector('.empty-note');
    var filter = function (cat) {
      cats.forEach(function (c) {
        var on = c.dataset.cat === cat;
        c.classList.toggle('active', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      var shown = 0;
      items.forEach(function (el) {
        var show = cat === '전체' || el.dataset.postCat === cat;
        el.hidden = !show;
        if (show) shown += 1;
      });
      if (empty) empty.classList.toggle('show', shown === 0);
    };
    cats.forEach(function (c) {
      c.addEventListener('click', function () {
        var cat = c.dataset.cat;
        filter(cat);
        try {
          var url = location.pathname + (cat === '전체' ? '' : '?cat=' + encodeURIComponent(cat));
          history.replaceState(null, '', url);
        } catch (e) {}
      });
    });
    var want = null;
    try { want = new URLSearchParams(location.search).get('cat'); } catch (e) {}
    if (want && cats.some(function (c) { return c.dataset.cat === want; })) filter(want);
  }

  /* 복사 버튼 + 토스트 */
  var toastEl = document.querySelector('.toast');
  var toastTimer = null;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
  }
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var target = document.querySelector(btn.dataset.copy);
      if (!target) return;
      var text = target.innerText.replace(/\s+$/, '');
      var label = btn.getAttribute('data-label') || btn.textContent;
      btn.setAttribute('data-label', label);
      copyText(text).then(function (ok) {
        btn.textContent = ok ? '복사됨 ✓' : '복사 실패';
        toast(ok ? '프롬프트를 복사했어요' : '복사에 실패했어요. 길게 눌러 직접 복사해 주세요');
        setTimeout(function () { btn.textContent = label; }, 1800);
      });
    });
  });
})();
