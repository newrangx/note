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

  /* 상단 메뉴의 카테고리 링크(?cat=) — 홈 목록 필터 + 활성 표시 */
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.nav-link[data-cat]'));
  var items = Array.prototype.slice.call(document.querySelectorAll('[data-post-cat]'));
  var empty = document.querySelector('.empty-note');
  if (navLinks.length) {
    var filter = function (cat) {
      navLinks.forEach(function (a) {
        var on = (a.dataset.cat || '') === (cat || '');
        a.classList.toggle('is-active', on);
        if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      });
      if (!items.length) return; /* 글 상세 등 목록이 없는 페이지: 활성 표시만 맞춘다 */
      var shown = 0;
      items.forEach(function (el) {
        var show = !cat || el.dataset.postCat === cat;
        el.hidden = !show;
        if (show) shown += 1;
      });
      if (empty) empty.classList.toggle('show', shown === 0);
    };
    navLinks.forEach(function (a) {
      a.addEventListener('click', function (ev) {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;
        if (!items.length) return; /* 홈이 아니면 그냥 홈의 필터 주소로 이동 */
        ev.preventDefault();
        var cat = a.dataset.cat || '';
        filter(cat);
        try {
          var url = location.pathname + (cat ? '?cat=' + encodeURIComponent(cat) : '');
          history.replaceState(null, '', url);
        } catch (e) {}
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
    var want = null;
    try { want = new URLSearchParams(location.search).get('cat'); } catch (e) {}
    if (want && navLinks.some(function (a) { return (a.dataset.cat || '') === want; })) {
      filter(want);
    } else if (items.length) {
      filter('');
    }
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
