/* 뉴랑 작업실 — 카테고리 필터 · 복사 버튼 (테마는 OS 설정을 자동으로 따른다) */
(function () {
  'use strict';

  /* ---------- 홈 목록: 카테고리(?cat=) · 태그(?tag=) · 검색 · 더 보기 ---------- */
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.nav-link[data-cat]'));
  var leadEl = document.querySelector('.lead');
  var listEls = Array.prototype.slice.call(document.querySelectorAll('.post-item'));
  var homePosts = (leadEl ? [leadEl] : []).concat(listEls);
  var empty = document.querySelector('.empty-note');
  var searchInput = document.querySelector('.search-input');
  var searchClear = document.querySelector('[data-search-clear]');
  var searchStatus = document.querySelector('[data-search-status]');
  var homeTools = document.querySelector('[data-home-tools]');
  var masthead = document.querySelector('.masthead');
  var searchToggle = document.querySelector('[data-search-toggle]');
  var searchClose = document.querySelector('[data-search-close]');
  var tagBanner = document.querySelector('[data-tag-banner]');
  var tagNameEl = document.querySelector('[data-tag-name]');
  var tagCountEl = document.querySelector('[data-tag-count]');
  var tagAllLink = document.querySelector('.tag-banner-all');
  var moreBtn = document.querySelector('[data-more-btn]');
  var MORE_FIRST = 11; /* 대표 글 1편을 뺀 처음 목록 글 수 (대표 글 포함 12편) */
  var isHome = homePosts.length > 0 || !!searchInput;
  var state = { cat: '', tag: '', q: '', expanded: false };

  function readUrl() {
    try {
      var sp = new URLSearchParams(location.search);
      state.cat = sp.get('cat') || '';
      state.tag = sp.get('tag') || '';
    } catch (e) { state.cat = ''; state.tag = ''; }
    if (state.cat && navLinks.length && !navLinks.some(function (a) { return (a.dataset.cat || '') === state.cat; })) state.cat = '';
  }

  function matchesPost(el) {
    if (state.cat && el.dataset.postCat !== state.cat) return false;
    if (state.tag && (el.dataset.tags || '').indexOf('|' + state.tag.toLowerCase() + '|') === -1) return false;
    var tokens = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length) {
      var blob = el.dataset.search || '';
      for (var i = 0; i < tokens.length; i++) if (blob.indexOf(tokens[i]) === -1) return false;
    }
    return true;
  }

  function paintNav() {
    navLinks.forEach(function (a) {
      var on = (a.dataset.cat || '') === (state.cat || '') && !state.tag;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  /* 좁은 화면(≤980px) 헤더 검색줄 펼치기·접기. 넓은 화면에서는 검색창이 헤더에 항상 떠 있다. */
  function setSearchOpen(open, focusInput) {
    if (!masthead || !searchToggle) return;
    masthead.classList.toggle('is-search-open', !!open);
    searchToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    searchToggle.setAttribute('aria-label', open ? '글 검색 닫기' : '글 검색 열기');
    if (open && focusInput && searchInput) {
      try { searchInput.focus({ preventScroll: true }); } catch (e) { searchInput.focus(); }
    }
  }

  function renderHome() {
    if (!isHome) { paintNav(); return; }
    var filtering = !!(state.cat || state.tag || state.q.trim());
    var matched = 0;
    var restSeen = 0;
    homePosts.forEach(function (el) {
      var ok = matchesPost(el);
      var show;
      if (filtering) {
        show = ok;
      } else if (el === leadEl) {
        show = true;
      } else {
        restSeen += 1;
        show = state.expanded || restSeen <= MORE_FIRST;
      }
      el.hidden = !show;
      if (show) matched += 1;
    });
    if (moreBtn) {
      var remain = Math.max(0, listEls.length - MORE_FIRST);
      if (filtering) {
        moreBtn.hidden = true;
      } else {
        moreBtn.hidden = state.expanded || remain === 0;
        moreBtn.textContent = '더 보기 (남은 ' + remain + '편)';
      }
    }
    if (tagBanner) {
      tagBanner.hidden = !state.tag;
      if (state.tag) {
        if (tagNameEl) tagNameEl.textContent = state.tag;
        if (tagCountEl) tagCountEl.textContent = '(' + matched + '편)';
      }
    }
    if (searchStatus) {
      var q = state.q.trim();
      if (q) {
        searchStatus.hidden = false;
        searchStatus.textContent = '‘' + q + '’ 검색 결과 ' + matched + '편';
      } else {
        searchStatus.hidden = true;
      }
    }
    if (searchClear) searchClear.hidden = !(searchInput && searchInput.value);
    if (searchToggle) searchToggle.classList.toggle('is-active', !!state.q.trim());
    if (homeTools) homeTools.hidden = !((tagBanner && !tagBanner.hidden) || (searchStatus && !searchStatus.hidden));
    if (empty) {
      if (matched === 0 && filtering) {
        empty.textContent = state.q.trim()
          ? '검색 결과가 없어요. 다른 단어로 찾아보세요.'
          : (state.tag ? '이 태그의 글은 아직 없습니다.' : '이 카테고리의 글은 아직 없습니다.');
        empty.classList.add('show');
      } else {
        empty.classList.remove('show');
      }
    }
    paintNav();
  }

  function syncUrl() {
    try {
      var sp = new URLSearchParams();
      if (state.cat) sp.set('cat', state.cat);
      if (state.tag) sp.set('tag', state.tag);
      var qs = sp.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
    } catch (e) {}
  }

  if (navLinks.length) {
    navLinks.forEach(function (a) {
      a.addEventListener('click', function (ev) {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;
        if (!isHome) return; /* 홈이 아니면 그냥 홈의 필터 주소로 이동 */
        ev.preventDefault();
        state.cat = a.dataset.cat || '';
        state.tag = '';
        state.q = '';
        state.expanded = false;
        if (searchInput) searchInput.value = '';
        setSearchOpen(false, false);
        syncUrl();
        renderHome();
        try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
      });
    });
  }

  if (isHome) {
    readUrl();
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        state.q = searchInput.value;
        state.expanded = false;
        renderHome();
      });
      searchInput.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') ev.preventDefault();
        if (ev.key === 'Escape') {
          if (searchInput.value) {
            searchInput.value = ''; state.q = ''; renderHome();
          } else if (masthead && masthead.classList.contains('is-search-open')) {
            setSearchOpen(false, false);
            if (searchToggle) searchToggle.focus();
          }
        }
      });
    }
    if (searchToggle) {
      searchToggle.addEventListener('click', function () {
        var open = !(masthead && masthead.classList.contains('is-search-open'));
        setSearchOpen(open, true);
      });
    }
    if (searchClose) {
      searchClose.addEventListener('click', function () {
        setSearchOpen(false, false);
        if (searchToggle) searchToggle.focus();
      });
    }
    if (searchClear) {
      searchClear.addEventListener('click', function () {
        if (searchInput) { searchInput.value = ''; searchInput.focus(); }
        state.q = '';
        state.expanded = false;
        renderHome();
      });
    }
    if (moreBtn) {
      moreBtn.addEventListener('click', function () {
        state.expanded = true;
        renderHome();
      });
    }
    if (tagAllLink) {
      tagAllLink.addEventListener('click', function (ev) {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;
        ev.preventDefault();
        state.tag = '';
        state.cat = '';
        state.q = '';
        state.expanded = false;
        if (searchInput) searchInput.value = '';
        syncUrl();
        renderHome();
        try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
      });
    }
    renderHome();
    window.addEventListener('popstate', function () {
      readUrl();
      state.expanded = false;
      renderHome();
    });
  } else if (navLinks.length) {
    readUrl();
    paintNav();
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

  /* ---------- 글 하단: 링크 복사 · 공유하기 ---------- */
  var shareCopy = document.querySelector('[data-share-copy]');
  var shareSend = document.querySelector('[data-share-send]');
  function pageUrl() { return location.href.split('#')[0]; }
  function flashShare(btn) {
    if (!btn) return;
    btn.classList.add('is-done');
    setTimeout(function () { btn.classList.remove('is-done'); }, 1400);
  }
  if (shareCopy) {
    shareCopy.addEventListener('click', function () {
      copyText(pageUrl()).then(function (ok) {
        toast(ok ? '복사됐어요' : '복사에 실패했어요. 주소창의 주소를 길게 눌러 복사해 주세요');
        if (ok) flashShare(shareCopy);
      });
    });
  }
  if (shareSend) {
    shareSend.addEventListener('click', function () {
      if (navigator.share) {
        navigator.share({ title: document.title, url: pageUrl() }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          copyText(pageUrl()).then(function (ok) {
            toast(ok ? '복사됐어요' : '공유할 수 없어요');
            if (ok) flashShare(shareSend);
          });
        });
      } else {
        copyText(pageUrl()).then(function (ok) {
          toast(ok ? '복사됐어요' : '복사에 실패했어요');
          if (ok) flashShare(shareSend);
        });
      }
    });
  }

  /* ---------- 읽기 진행 바 + PC 우측 작은 목차 ---------- */
  var readBar = document.querySelector('[data-read-bar]');
  var toc = document.querySelector('[data-toc]');
  var tocLinks = toc ? Array.prototype.slice.call(toc.querySelectorAll('[data-toc-link]')) : [];
  var tocTargets = tocLinks.map(function (a) {
    var id = (a.getAttribute('href') || '').slice(1);
    return id ? document.getElementById(id) : null;
  });
  var artFoot = document.querySelector('.art-foot');
  var artBody = document.querySelector('.art-body');
  var ticking = false;

  function updateReading() {
    ticking = false;
    if (readBar) {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      readBar.style.width = (p * 100).toFixed(2) + '%';
    }
    if (toc && artBody) {
      var bTop = artBody.getBoundingClientRect().top;
      var fBottom = artFoot ? artFoot.getBoundingClientRect().bottom : window.innerHeight;
      toc.classList.toggle('is-visible', bTop < 120 && fBottom > 140);
      var cur = -1;
      for (var i = 0; i < tocTargets.length; i++) {
        var t = tocTargets[i];
        if (t && t.getBoundingClientRect().top <= 130) cur = i;
      }
      tocLinks.forEach(function (a, k) {
        var on = k === cur;
        a.classList.toggle('is-active', on);
        if (on) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
      });
      if (cur >= 0 && toc.scrollHeight > toc.clientHeight + 4) {
        var act = tocLinks[cur];
        var tr = toc.getBoundingClientRect(), ar = act.getBoundingClientRect();
        if (ar.top < tr.top + 20 || ar.bottom > tr.bottom - 20) toc.scrollTop += (ar.top - tr.top) - toc.clientHeight / 2;
      }
    }
  }
  function requestReading() {
    if (!ticking) { ticking = true; requestAnimationFrame(updateReading); }
  }
  if (readBar || toc) {
    window.addEventListener('scroll', requestReading, { passive: true });
    window.addEventListener('resize', requestReading);
    updateReading();
  }
})();
