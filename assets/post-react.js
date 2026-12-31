/* 뉴랑 작업실 — 글 하단 공감(좋아요) · 조회수
   · 조회수: 같은 브라우저 세션(sessionStorage)에서 한 번만 +1 (note_hit_view)
   · 공감: 방문자 ID(localStorage)의 SHA-256 해시로 중복 방지, 다시 누르면 해제 (note_toggle_like)
   · SQL 미적용(404) 이면 콘솔 에러 없이 이 영역을 조용히 숨긴다. */
(function () {
  'use strict';

  var root = document.querySelector('[data-post-react]');
  if (!root || !window.NoteRPC) return;

  var slug = root.getAttribute('data-post-slug') || '';
  var likeBtn = root.querySelector('[data-react-like]');
  var likeCount = root.querySelector('[data-react-like-count]');
  var viewCount = root.querySelector('[data-react-view-count]');

  var liked = false;
  var busy = false;
  var visible = false;

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  function ssGet(k) { try { return window.sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { window.sessionStorage.setItem(k, v); } catch (e) {} }

  function visitorId() {
    var k = 'note_visitor_id';
    var v = lsGet(k);
    if (v && v.length >= 16) return v;
    var bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    v = 'v-' + Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    lsSet(k, v);
    return v;
  }

  function num(n) {
    var v = Number(n || 0);
    if (!isFinite(v)) v = 0;
    return v.toLocaleString('ko-KR');
  }

  function paintViews(n) { if (viewCount) viewCount.textContent = num(n); }

  function paintLikes(n) {
    if (likeCount) likeCount.textContent = num(n);
    if (likeBtn) {
      likeBtn.classList.toggle('is-liked', liked);
      likeBtn.setAttribute('aria-pressed', liked ? 'true' : 'false');
    }
  }

  function show() {
    if (visible) return;
    visible = true;
    root.hidden = false;
  }

  function load() {
    liked = lsGet('note_liked_' + slug) === '1';
    var viewedKey = 'note_viewed_' + slug;
    var already = !!ssGet(viewedKey);
    var req = already
      ? window.NoteRPC.call('note_get_post_stats', { p_slug: slug })
      : window.NoteRPC.call('note_hit_view', { p_slug: slug });

    req.then(function (res) {
      if (!res || res.ok === false) return;
      if (!already) ssSet(viewedKey, '1');
      paintViews(res.views);
      paintLikes(res.likes);
      show();
    }, function () {
      /* SQL 미실행·오프라인: 조용히 숨김 (콘솔 에러 없음) */
    });

    if (likeBtn) {
      likeBtn.addEventListener('click', function () {
        if (busy) return;
        busy = true;
        likeBtn.disabled = true;
        window.NoteRPC.call('note_toggle_like', { p_slug: slug, p_visitor_id: visitorId() })
          .then(function (res) {
            busy = false;
            likeBtn.disabled = false;
            if (!res || res.ok === false) return;
            liked = !!res.liked;
            lsSet('note_liked_' + slug, liked ? '1' : '0');
            paintViews(res.views);
            paintLikes(res.likes);
            show();
          }, function () {
            busy = false;
            likeBtn.disabled = false;
          });
      });
    }
  }

  load();
})();
