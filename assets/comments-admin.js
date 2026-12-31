/* 뉴랑 작업실 — 댓글 관리 페이지 (/note/comments-admin/)
   · 관리자 비밀번호 확인은 Supabase RPC(note_admin_guard)가 서버에서 한다.
   · 승인/숨김/삭제 모두 RPC(note_admin_set_status · note_admin_delete_comment).
   · 모든 댓글 글자는 textContent 로만 그린다(XSS 방지). */
(function () {
  'use strict';

  if (!window.NoteRPC) return;

  var loginBox = document.querySelector('[data-adm-login]');
  var loginForm = document.querySelector('[data-adm-login-form]');
  var loginMsg = document.querySelector('[data-adm-login-msg]');
  var loginBtn = document.querySelector('[data-adm-login-btn]');
  var panel = document.querySelector('[data-adm-panel]');
  var msgEl = document.querySelector('[data-adm-msg]');
  var listEl = document.querySelector('[data-adm-list]');
  var emptyEl = document.querySelector('[data-adm-empty]');
  var tabs = Array.prototype.slice.call(document.querySelectorAll('[data-adm-filter]'));
  var nAll = document.querySelector('[data-adm-n-all]');
  var nPending = document.querySelector('[data-adm-n-pending]');
  var nApproved = document.querySelector('[data-adm-n-approved]');
  var nHidden = document.querySelector('[data-adm-n-hidden]');
  var refreshBtn = document.querySelector('[data-adm-refresh]');
  var logoutBtn = document.querySelector('[data-adm-logout]');

  var pw = '';
  try { pw = sessionStorage.getItem('note_admin_pw') || ''; } catch (e) { pw = ''; }
  var items = [];
  var filter = 'all';
  var loading = false;

  var STATUS_LABEL = { pending: '확인 대기', approved: '공개', hidden: '숨김' };
  var REASON_LABEL = {
    link: '링크·주소',
    contact: '연락처·메신저 유도',
    phone: '전화번호',
    illegal: '불법·도박·대출 키워드',
    promo: '수익·홍보 키워드',
    nickname: '닉네임 광고'
  };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function reasonText(code) {
    if (!code) return '';
    return String(code).split(',').filter(Boolean).map(function (c) {
      return REASON_LABEL[c] || c;
    }).join(' · ');
  }

  function setLoginMsg(t) {
    loginMsg.textContent = t || '';
    loginMsg.hidden = !t;
  }
  function setMsg(t, kind) {
    msgEl.textContent = t || '';
    msgEl.className = 'cmt-msg' + (kind ? ' is-' + kind : '');
    msgEl.hidden = !t;
  }

  function showLogin() {
    panel.hidden = true;
    loginBox.hidden = false;
    try { document.querySelector('#adm-pw').focus(); } catch (e) {}
  }
  function showPanel() {
    loginBox.hidden = true;
    panel.hidden = false;
  }

  function authErrorText(err) {
    if (!err) return '불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
    if (err.notReady) return '댓글 기능이 아직 준비되지 않았어요. Supabase SQL Editor에서 note_comments.sql 을 먼저 실행해 주세요.';
    var m = String(err.message || '');
    if (m === 'admin_password_default') return '아직 초기 관리자 비밀번호예요. SQL 파일의 비밀번호를 바꿔 다시 실행하거나, 안내된 UPDATE 문으로 바꿔 주세요.';
    if (m === 'admin_not_set') return '관리자 비밀번호가 설정되지 않았어요. note_comments.sql 을 실행해 주세요.';
    if (m === 'unauthorized') return '관리자 비밀번호가 맞지 않아요.';
    if (err.network) return '인터넷 연결을 확인해 주세요.';
    return '불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
  }

  function handleAuthFailure(err) {
    pw = '';
    try { sessionStorage.removeItem('note_admin_pw'); } catch (e) {}
    showLogin();
    setLoginMsg(authErrorText(err));
  }

  function updateCounts() {
    var c = { all: items.length, pending: 0, approved: 0, hidden: 0 };
    items.forEach(function (it) { if (c[it.status] !== undefined) c[it.status] += 1; });
    nAll.textContent = String(c.all);
    nPending.textContent = String(c.pending);
    nApproved.textContent = String(c.approved);
    nHidden.textContent = String(c.hidden);
  }

  function makeBtn(label, act) {
    var b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-act', act);
    b.textContent = label;
    return b;
  }

  function renderItem(it) {
    var li = document.createElement('li');
    li.className = 'adm-item';
    li.setAttribute('data-id', String(it.id));

    var top = document.createElement('div');
    top.className = 'adm-item-top';

    var st = document.createElement('span');
    st.className = 'adm-status is-' + it.status;
    st.textContent = STATUS_LABEL[it.status] || it.status;
    top.appendChild(st);

    var a = document.createElement('a');
    a.className = 'adm-slug';
    a.href = '../article/' + encodeURIComponent(it.slug) + '/';
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = '/article/' + it.slug + '/';
    top.appendChild(a);

    var time = document.createElement('time');
    time.className = 'adm-date';
    time.textContent = fmtDate(it.created_at);
    top.appendChild(time);

    li.appendChild(top);

    var nick = document.createElement('strong');
    nick.className = 'adm-nick';
    nick.textContent = it.nickname;
    li.appendChild(nick);

    var body = document.createElement('p');
    body.className = 'adm-text';
    body.textContent = it.body;
    li.appendChild(body);

    var rt = reasonText(it.spam_reason);
    if (rt) {
      var reason = document.createElement('p');
      reason.className = 'adm-reason';
      reason.textContent = '의심 사유: ' + rt;
      li.appendChild(reason);
    }

    var actions = document.createElement('div');
    actions.className = 'adm-actions';
    if (it.status !== 'approved') {
      var bApprove = makeBtn('공개(승인)', 'approved');
      bApprove.addEventListener('click', function () { setStatus(it, 'approved'); });
      actions.appendChild(bApprove);
    }
    if (it.status !== 'hidden') {
      var bHide = makeBtn('숨김', 'hidden');
      bHide.addEventListener('click', function () { setStatus(it, 'hidden'); });
      actions.appendChild(bHide);
    }
    if (it.status !== 'pending') {
      var bWait = makeBtn('대기로', 'pending');
      bWait.addEventListener('click', function () { setStatus(it, 'pending'); });
      actions.appendChild(bWait);
    }
    var bDel = makeBtn('삭제', 'delete');
    bDel.addEventListener('click', function () { removeItem(it); });
    actions.appendChild(bDel);
    li.appendChild(actions);

    return li;
  }

  function render() {
    updateCounts();
    listEl.textContent = '';
    var shown = items.filter(function (it) { return filter === 'all' || it.status === filter; });
    shown.forEach(function (it) { listEl.appendChild(renderItem(it)); });
    emptyEl.hidden = shown.length > 0;
    tabs.forEach(function (t) {
      t.classList.toggle('is-on', (t.getAttribute('data-adm-filter') || 'all') === filter);
    });
  }

  function setStatus(it, status) {
    if (loading) return;
    loading = true;
    setMsg('');
    window.NoteRPC.call('note_admin_set_status', {
      p_password: pw,
      p_id: it.id,
      p_status: status
    }).then(function (res) {
      loading = false;
      if (!res || res.ok === false) {
        setMsg('상태를 바꾸지 못했어요. 새로고침 후 다시 시도해 주세요.', 'warn');
        return;
      }
      it.status = status;
      setMsg('"' + it.nickname + '" 댓글을 ' + (STATUS_LABEL[status] || status) + '로 바꿨어요.', 'ok');
      render();
    }, function (err) {
      loading = false;
      if (err && !err.notReady && String(err.message) === 'unauthorized') {
        handleAuthFailure(err);
        return;
      }
      setMsg(authErrorText(err), 'warn');
    });
  }

  function removeItem(it) {
    if (loading) return;
    var ok = false;
    try { ok = window.confirm('"' + it.nickname + '" 댓글을 완전히 삭제할까요? 되돌릴 수 없어요.'); } catch (e) { ok = false; }
    if (!ok) return;
    loading = true;
    setMsg('');
    window.NoteRPC.call('note_admin_delete_comment', {
      p_password: pw,
      p_id: it.id
    }).then(function (res) {
      loading = false;
      if (!res || res.ok === false) {
        setMsg('삭제하지 못했어요. 새로고침 후 다시 시도해 주세요.', 'warn');
        return;
      }
      items = items.filter(function (x) { return x.id !== it.id; });
      setMsg('"' + it.nickname + '" 댓글을 삭제했어요.', 'ok');
      render();
    }, function (err) {
      loading = false;
      if (err && !err.notReady && String(err.message) === 'unauthorized') {
        handleAuthFailure(err);
        return;
      }
      setMsg(authErrorText(err), 'warn');
    });
  }

  function load(silent) {
    if (!pw) { showLogin(); return; }
    if (loading) return;
    loading = true;
    if (!silent) setMsg('');
    window.NoteRPC.call('note_admin_list_comments', {
      p_password: pw,
      p_status: ''
    }).then(function (rows) {
      loading = false;
      try { sessionStorage.setItem('note_admin_pw', pw); } catch (e) {}
      items = Array.isArray(rows) ? rows : [];
      showPanel();
      render();
    }, function (err) {
      loading = false;
      if (err && err.notReady) {
        showLogin();
        setLoginMsg(authErrorText(err));
        return;
      }
      handleAuthFailure(err);
    });
  }

  loginForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var v = loginForm.elements.pw.value || '';
    if (!v) { setLoginMsg('관리자 비밀번호를 입력해 주세요.'); return; }
    setLoginMsg('');
    pw = v;
    loginBtn.disabled = true;
    load();
    setTimeout(function () { loginBtn.disabled = false; }, 400);
  });

  tabs.forEach(function (t) {
    t.addEventListener('click', function () {
      filter = t.getAttribute('data-adm-filter') || 'all';
      render();
    });
  });

  if (refreshBtn) refreshBtn.addEventListener('click', function () { load(); });
  if (logoutBtn) {
    logoutBtn.addEventListener('click', function () {
      pw = '';
      try { sessionStorage.removeItem('note_admin_pw'); } catch (e) {}
      items = [];
      listEl.textContent = '';
      setLoginMsg('');
      showLogin();
    });
  }

  if (pw) {
    showPanel();
    load(true);
  } else {
    showLogin();
  }
})();
