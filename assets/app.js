/* 뉴랑 작업실 — 카테고리 필터 · 복사 버튼 (테마는 OS 설정을 자동으로 따른다) */
(function () {
  'use strict';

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
  /* ---------- 사진 갤러리: 모바일 가로 스와이프 인디케이터 ---------- */
  var galleries = Array.prototype.slice.call(document.querySelectorAll('[data-gallery]'));
  galleries.forEach(function (g) {
    var track = g.querySelector('.gallery-track');
    var dots = Array.prototype.slice.call(g.querySelectorAll('.gallery-dot'));
    var countEl = g.querySelector('.gallery-count');
    if (!track || !dots.length) return;
    var isSwipeGallery = g.classList.contains('gallery--swipe');
    var items = Array.prototype.slice.call(track.children);
    var total = items.length;
    var cur = 0, raf = 0;
    function isSwipe() { return track.scrollWidth > track.clientWidth + 1; }
    /* 지금 보고 있는 장 높이에 맞춰 트랙 높이를 맞춘다 — 비율이 다른 사진 사이의 빈 공백 제거 */
    function syncHeight() {
      if (!isSwipeGallery) return;
      if (!isSwipe()) { track.style.height = ''; return; }
      var it = items[cur];
      if (!it) return;
      var h = it.offsetHeight;
      if (h && Math.abs(parseFloat(track.style.height || '0') - h) > 0.5) track.style.height = h + 'px';
    }
    function paint(i) {
      if (i !== cur || !dots[i] || !dots[i].classList.contains('is-on')) {
        cur = i;
        dots.forEach(function (d, k) { d.classList.toggle('is-on', k === i); });
        if (countEl) countEl.textContent = (i + 1) + ' / ' + total;
      }
      syncHeight();
    }
    function itemLeft(it) {
      return it.getBoundingClientRect().left - track.getBoundingClientRect().left + track.scrollLeft;
    }
    function read() {
      raf = 0;
      if (!isSwipe()) { syncHeight(); return; } /* PC 2열 그리드에서는 표시할 필요 없음 */
      var x = track.scrollLeft, best = 0, bd = Infinity;
      items.forEach(function (it, k) {
        var d = Math.abs(itemLeft(it) - x);
        if (d < bd) { bd = d; best = k; }
      });
      paint(best);
    }
    function schedule() {
      if (!raf) raf = requestAnimationFrame(read);
    }
    track.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    items.forEach(function (it) {
      var im = it.querySelector('img');
      if (im) { im.addEventListener('load', schedule); im.addEventListener('error', schedule); }
    });
    if (window.ResizeObserver) {
      try {
        var ro = new ResizeObserver(function () { syncHeight(); });
        items.forEach(function (it) { ro.observe(it); });
      } catch (e) {}
    }
    schedule();
    dots.forEach(function (d, k) {
      d.addEventListener('click', function () {
        var it = items[k];
        if (!it) return;
        try { track.scrollTo({ left: itemLeft(it), behavior: 'smooth' }); }
        catch (e) { track.scrollLeft = itemLeft(it); }
        paint(k);
      });
    });
  });

  /* ---------- 사진 크게 보기(라이트박스) ---------- */
  var lb = null, lbImg, lbCap, lbCount, lbPrev, lbNext, lbClose;
  var lbList = [], lbIdx = 0, lbLastFocus = null, lbSwipedAt = 0;

  function capHtml(el) {
    if (!el) return '';
    var t = el.cloneNode(true);
    Array.prototype.slice.call(t.querySelectorAll('.src-link')).forEach(function (x) { x.remove(); });
    return t.innerHTML;
  }

  function buildLightbox() {
    lb = document.createElement('div');
    lb.className = 'lb';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', '사진 크게 보기');
    lb.hidden = true;
    lb.innerHTML =
      '<div class="lb-stage"><img class="lb-img" alt="" decoding="async"></div>' +
      '<button type="button" class="lb-btn lb-close" aria-label="닫기">✕</button>' +
      '<button type="button" class="lb-btn lb-nav lb-prev" aria-label="이전 사진">‹</button>' +
      '<button type="button" class="lb-btn lb-nav lb-next" aria-label="다음 사진">›</button>' +
      '<div class="lb-foot"><p class="lb-cap"></p><span class="lb-count"></span></div>';
    document.body.appendChild(lb);
    lbImg = lb.querySelector('.lb-img');
    lbCap = lb.querySelector('.lb-cap');
    lbCount = lb.querySelector('.lb-count');
    lbPrev = lb.querySelector('.lb-prev');
    lbNext = lb.querySelector('.lb-next');
    lbClose = lb.querySelector('.lb-close');
    lbClose.addEventListener('click', closeLightbox);
    lbPrev.addEventListener('click', function () { stepLightbox(-1); });
    lbNext.addEventListener('click', function () { stepLightbox(1); });
    lb.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.lb-btn')) return;
      if (Date.now() - lbSwipedAt < 450) return; /* 스와이프 직후 따라오는 클릭은 무시 */
      closeLightbox();
    });
    var tx = 0, ty = 0, tt = 0;
    lb.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      tx = e.touches[0].clientX; ty = e.touches[0].clientY; tt = Date.now();
    }, { passive: true });
    lb.addEventListener('touchend', function (e) {
      if (!e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - tx;
      var dy = e.changedTouches[0].clientY - ty;
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.4 && Date.now() - tt < 600) {
        if (lbList.length > 1) { lbSwipedAt = Date.now(); stepLightbox(dx < 0 ? 1 : -1); }
      }
    }, { passive: true });
  }

  function showLightbox(i) {
    if (!lbList.length) return;
    var n = lbList.length;
    lbIdx = ((i % n) + n) % n;
    var item = lbList[lbIdx];
    lbImg.src = item.href;
    lbImg.alt = item.alt;
    lbCap.innerHTML = item.cap;
    if (n > 1) {
      lbCount.textContent = (lbIdx + 1) + ' / ' + n;
      lbPrev.hidden = false;
      lbNext.hidden = false;
    } else {
      lbCount.textContent = '';
      lbPrev.hidden = true;
      lbNext.hidden = true;
    }
  }

  function stepLightbox(d) {
    if (lbList.length < 2) return;
    showLightbox(lbIdx + d);
  }

  function openLightbox(a) {
    if (!lb) buildLightbox();
    var fig = a.closest('figure');
    var img = a.querySelector('img');
    var gal = a.closest('[data-gallery]');
    lbList = [];
    if (gal) {
      Array.prototype.slice.call(gal.querySelectorAll('.fig-zoom')).forEach(function (link) {
        var f = link.closest('figure');
        var im = link.querySelector('img');
        lbList.push({
          href: link.getAttribute('href'),
          alt: im ? im.alt : '',
          cap: capHtml(f ? f.querySelector('figcaption') : null)
        });
      });
    } else {
      lbList.push({
        href: a.getAttribute('href'),
        alt: img ? img.alt : '',
        cap: capHtml(fig ? fig.querySelector('figcaption') : null)
      });
    }
    var idx = gal ? Math.max(0, Array.prototype.slice.call(gal.querySelectorAll('.fig-zoom')).indexOf(a)) : 0;
    lbLastFocus = document.activeElement;
    lb.hidden = false;
    document.documentElement.classList.add('lb-open');
    showLightbox(idx);
    try { lbClose.focus({ preventScroll: true }); } catch (e) { lbClose.focus(); }
  }

  function closeLightbox() {
    if (!lb || lb.hidden) return;
    lb.hidden = true;
    document.documentElement.classList.remove('lb-open');
    lbImg.removeAttribute('src');
    if (lbLastFocus && lbLastFocus.focus) {
      try { lbLastFocus.focus({ preventScroll: true }); } catch (e) { try { lbLastFocus.focus(); } catch (e2) {} }
    }
  }

  document.addEventListener('click', function (e) {
    if (!e.target || !e.target.closest) return;
    var a = e.target.closest('.art-body .fig-zoom');
    if (!a) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    e.preventDefault();
    openLightbox(a);
  });
  document.addEventListener('keydown', function (e) {
    if (!lb || lb.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); closeLightbox(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepLightbox(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); stepLightbox(1); }
  });
})();
