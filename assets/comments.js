/* 뉴랑 작업실 — 글 하단 댓글 (로그인 없이 닉네임·비밀번호)
   · 목록·작성·삭제 모두 Supabase RPC(note_*)로만 동작한다. 모든 글자는 textContent 로만 그려 XSS 를 막는다.
   · SQL 미적용(404 · PGRST202 등)이면 콘솔 에러 없이 "댓글 기능을 준비 중이에요." 만 조용히 보여 준다.
   · 스팸 차단 4겹: ① 숨은 허니팟 칸 ② 페이지 로드 3초 + 60초 연속 등록 제한 ③ 링크·불법 문구 필터(서버) ④ 해시 비밀번호 */
(function () {
  'use strict';

  var section = document.querySelector('[data-comments]');
  if (!section || !window.NoteRPC) return;

  var slug = section.getAttribute('data-comment-slug') || '';
  var listEl = section.querySelector('[data-cmt-list]');
  var countEl = section.querySelector('[data-cmt-count]');
  var emptyEl = section.querySelector('[data-cmt-empty]');
  var statusEl = section.querySelector('[data-cmt-status]');
  var form = section.querySelector('[data-cmt-form]');
  var cancelBtn = section.querySelector('[data-cmt-cancel]');
  var msgEl = section.querySelector('[data-cmt-msg]');
  var hintEl = section.querySelector('[data-cmt-hint]');
  var submitBtn = section.querySelector('[data-cmt-submit]');
  var dialog = section.querySelector('[data-cmt-dialog]');
  var delForm = section.querySelector('[data-cmt-del-form]');
  var delMsg = section.querySelector('[data-cmt-del-msg]');
  var delOk = section.querySelector('[data-cmt-del-ok]');
  var delCancel = section.querySelector('[data-cmt-del-cancel]');

  var loadAt = Date.now();
  var busy = false;
  var deleteTarget = null;
  var HINT_DEFAULT = hintEl ? hintEl.textContent : '';
  var HINT_WARN = '링크·홍보 문구가 들어 있어요. 등록하면 관리자 확인 후 공개돼요.';
  var SUS_RE = /(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|kr|io|co|ly|me|xyz|top|shop|link)|bit\.ly|t\.me|카지노|바카라|토토|대출|텔레그램|카톡|오픈채팅|수익보장|주식리딩|01[016789][-.]?\d{3,4}[-.]?\d{4})/i;

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }

  function token() {
    var k = 'note_comment_token';
    var t = lsGet(k);
    if (t && t.length >= 16) return t;
    var bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    t = Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    lsSet(k, t);
    return t;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function setStatus(text) {
    if (!statusEl) return;
    if (text) {
      statusEl.textContent = text;
      statusEl.hidden = false;
    } else {
      statusEl.textContent = '';
      statusEl.hidden = true;
    }
  }

  function showMsg(text, kind) {
    if (!msgEl) return;
    msgEl.textContent = text || '';
    msgEl.className = 'cmt-msg' + (kind ? ' is-' + kind : '');
    msgEl.hidden = !text;
  }

  function setHintWarn(on) {
    if (!hintEl) return;
    hintEl.textContent = on ? HINT_WARN : HINT_DEFAULT;
    hintEl.classList.toggle('is-warn', !!on);
  }

  /* ---------- 초슬림 인라인 폼: 평소 1줄 → 포커스·입력 시 펼침 ---------- */
  var open = false;

  function bodyEl() { return form ? form.elements.body : null; }

  function growBody() {
    var ta = bodyEl();
    if (!ta) return;
    if (!open) { ta.style.height = ''; return; }
    ta.style.height = 'auto';
    var h = Math.max(76, Math.min(ta.scrollHeight + 2, 240));
    ta.style.height = h + 'px';
  }

  function blurForm() {
    try {
      if (form && document.activeElement && form.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    } catch (e) {}
  }

  function setOpen(on) {
    if (!form) return;
    open = !!on;
    form.classList.toggle('is-open', open);
    section.classList.toggle('is-open', open);
    if (open) {
      growBody();
    } else {
      var ta = bodyEl();
      if (ta) ta.style.height = '';
    }
  }

  /* 취소·빈내용 바깥클릭: 입력값을 비우고 1줄 상태로 접는다 */
  function collapseClean() {
    if (!form) return;
    blurForm();
    form.reset();
    setHintWarn(false);
    showMsg('');
    setOpen(false);
  }

  function updateCount() {
    var n = listEl ? listEl.children.length : 0;
    if (countEl) countEl.textContent = String(n);
    if (emptyEl) emptyEl.hidden = n > 0;
  }

  /* 댓글 하나를 DOM API 로만 만든다 (textContent → innerHTML 사용 안 함) */
  function renderComment(c) {
    var li = document.createElement('li');
    li.className = 'cmt-item';
    li.setAttribute('data-cmt-id', String(c.id));

    var head = document.createElement('div');
    head.className = 'cmt-item-head';

    var nick = document.createElement('span');
    nick.className = 'cmt-nick';
    nick.textContent = c.nickname;

    var time = document.createElement('time');
    time.className = 'cmt-date';
    time.textContent = fmtDate(c.created_at);

    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'cmt-del';
    del.textContent = '삭제';
    del.setAttribute('aria-label', c.nickname + ' 님의 댓글 삭제');
    del.addEventListener('click', function () { openDelete(c); });

    head.appendChild(nick);
    head.appendChild(time);
    head.appendChild(del);

    var body = document.createElement('p');
    body.className = 'cmt-body';
    body.textContent = c.body;

    li.appendChild(head);
    li.appendChild(body);
    return li;
  }

  function showNotReady() {
    setStatus('댓글 기능을 준비 중이에요.');
    if (form) form.hidden = true;
    if (emptyEl) emptyEl.hidden = true;
  }

  function loadComments() {
    return window.NoteRPC.call('note_list_comments', { p_slug: slug }).then(function (rows) {
      if (!Array.isArray(rows)) rows = [];
      listEl.textContent = '';
      rows.forEach(function (c) { listEl.appendChild(renderComment(c)); });
      setStatus('');
      updateCount();
      return rows;
    }, function (err) {
      if (err && err.notReady) {
        showNotReady();
        return [];
      }
      setStatus('댓글을 불러오지 못했어요. 잠시 후 다시 확인해 주세요.');
      return [];
    });
  }

  /* ---------- 댓글 삭제 모달 ---------- */
  function setDelMsg(text) {
    if (!delMsg) return;
    delMsg.textContent = text || '';
    delMsg.hidden = !text;
  }

  function openDelete(c) {
    if (!dialog || !delForm) return;
    deleteTarget = c;
    delForm.reset();
    setDelMsg('');
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    try { delForm.elements.delpw.focus(); } catch (e) {}
  }

  function closeDialog() {
    if (!dialog) return;
    if (typeof dialog.close === 'function') {
      if (dialog.open) dialog.close();
    } else {
      dialog.removeAttribute('open');
    }
  }

  if (delCancel) {
    delCancel.addEventListener('click', function () {
      deleteTarget = null;
      closeDialog();
    });
  }

  if (delForm) {
    delForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (!deleteTarget) return;
      var pw = delForm.elements.delpw.value || '';
      if (!pw) {
        setDelMsg('비밀번호를 입력해 주세요.');
        return;
      }
      setDelMsg('');
      if (delOk) delOk.disabled = true;
      window.NoteRPC.call('note_delete_comment', {
        p_id: deleteTarget.id,
        p_password: pw
      }).then(function (res) {
        if (delOk) delOk.disabled = false;
        if (res && res.ok) {
          var li = listEl.querySelector('[data-cmt-id="' + deleteTarget.id + '"]');
          if (li) li.parentNode.removeChild(li);
          deleteTarget = null;
          closeDialog();
          updateCount();
          showMsg('댓글을 삭제했어요.', 'ok');
        } else if (res && res.error === 'wrong_password') {
          setDelMsg('비밀번호가 맞지 않아요.');
        } else if (res && res.error === 'not_found') {
          deleteTarget = null;
          closeDialog();
          loadComments();
          showMsg('이미 삭제된 댓글이에요.', 'info');
        } else {
          setDelMsg('삭제하지 못했어요. 잠시 후 다시 시도해 주세요.');
        }
      }, function (err) {
        if (delOk) delOk.disabled = false;
        if (err && err.notReady) {
          closeDialog();
          showNotReady();
          return;
        }
        setDelMsg('삭제하지 못했어요. 잠시 후 다시 시도해 주세요.');
      });
    });
  }

  /* ---------- 댓글 등록 ---------- */
  if (form) {
    var bodyInput = form.elements.body;
    if (bodyInput) {
      bodyInput.addEventListener('focus', function () { if (!open) setOpen(true); });
      bodyInput.addEventListener('click', function () { if (!open) setOpen(true); });
      bodyInput.addEventListener('input', function () {
        if (!open && (bodyInput.value || '').trim() !== '') setOpen(true);
        setHintWarn(SUS_RE.test(bodyInput.value || ''));
        growBody();
      });
    }
    if (cancelBtn) {
      cancelBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        collapseClean();
      });
    }
    /* 내용이 비어 있을 때만 바깥 클릭으로 접는다 (입력 중 보호) */
    document.addEventListener('pointerdown', function (ev) {
      if (!open || !form) return;
      if (form.contains(ev.target)) return;
      if (bodyInput && (bodyInput.value || '').trim() !== '') return;
      collapseClean();
    });

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (busy) return;

      var nick = (form.elements.nickname.value || '').replace(/\s+/g, ' ').trim();
      var pw = form.elements.password.value || '';
      var body = (form.elements.body.value || '').trim();
      var hp = form.elements.website ? form.elements.website.value : '';

      showMsg('');

      /* ① 허니팟: 사람에겐 안 보이는 칸에 값이 있으면 조용히 성공한 척 버린다 */
      if (hp && hp.trim() !== '') {
        form.reset();
        setHintWarn(false);
        showMsg('댓글이 등록되었어요.', 'ok');
        return;
      }

      /* ② 페이지를 연 지 3초 안에 누른 제출은 막는다 */
      if (Date.now() - loadAt < 3000) {
        showMsg('페이지를 막 불러왔어요. 잠시 후 다시 눌러 주세요.', 'warn');
        return;
      }

      if (nick.length < 1 || nick.length > 20) {
        showMsg('닉네임은 1~20자로 입력해 주세요.', 'warn');
        form.elements.nickname.focus();
        return;
      }
      if (pw.length < 4 || pw.length > 64) {
        showMsg('비밀번호는 4자 이상으로 정해 주세요. (삭제할 때 필요해요)', 'warn');
        form.elements.password.focus();
        return;
      }
      if (body.length < 2 || body.length > 500) {
        showMsg('댓글 내용은 2~500자로 입력해 주세요.', 'warn');
        form.elements.body.focus();
        return;
      }

      /* ② 같은 브라우저에서 같은 글에 60초 안에 또 쓰면 막는다 */
      var lastKey = 'note_comment_last_' + slug;
      var last = parseInt(lsGet(lastKey) || '0', 10) || 0;
      var wait = 60000 - (Date.now() - last);
      if (wait > 0) {
        showMsg('댓글은 60초에 한 번만 등록할 수 있어요. ' + Math.ceil(wait / 1000) + '초 후에 다시 시도해 주세요.', 'warn');
        return;
      }

      busy = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = '등록 중…';
      }

      window.NoteRPC.call('note_add_comment', {
        p_slug: slug,
        p_nickname: nick,
        p_body: body,
        p_password: pw,
        p_honeypot: '',
        p_client_token: token(),
        p_elapsed_ms: Date.now() - loadAt
      }).then(function (res) {
        busy = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = '등록';
        }
        if (!res || !res.ok) {
          var e = res && res.error;
          if (e === 'rate') {
            var ra = res && res.retry_after ? Math.ceil(res.retry_after) : 60;
            showMsg('지금은 바로 등록할 수 없어요. ' + ra + '초 후에 다시 시도해 주세요.', 'warn');
          } else if (e === 'duplicate') {
            showMsg('같은 내용의 댓글이 이미 등록되어 있어요.', 'warn');
          } else if (e === 'blocked') {
            showMsg('링크·연락처가 포함된 불법·홍보성 문구는 등록할 수 없어요.', 'warn');
          } else if (e === 'too_fast') {
            showMsg('페이지를 막 불러왔어요. 잠시 후 다시 눌러 주세요.', 'warn');
          } else if (e === 'invalid_nickname') {
            showMsg('닉네임은 1~20자로 입력해 주세요.', 'warn');
          } else if (e === 'invalid_body') {
            showMsg('댓글 내용은 2~500자로 입력해 주세요.', 'warn');
          } else if (e === 'invalid_password') {
            showMsg('비밀번호는 4자 이상으로 정해 주세요.', 'warn');
          } else {
            showMsg('댓글을 등록하지 못했어요. 잠시 후 다시 시도해 주세요.', 'warn');
          }
          return;
        }

        lsSet(lastKey, String(Date.now()));

        if (res.status === 'approved' && res.comment) {
          listEl.appendChild(renderComment(res.comment));
          updateCount();
          showMsg('댓글이 등록되었어요.', 'ok');
        } else if (res.status === 'pending') {
          showMsg('링크나 홍보·연락처 문구가 포함되어 있어 관리자 확인 후 공개돼요.', 'info');
        } else {
          showMsg('댓글이 등록되었어요.', 'ok');
        }
        form.reset();
        setHintWarn(false);
        setOpen(false);
        blurForm();
      }, function (err) {
        busy = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = '등록';
        }
        if (err && err.notReady) {
          showNotReady();
          return;
        }
        showMsg('댓글을 등록하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.', 'warn');
      });
    });
  }

  loadComments();
})();
