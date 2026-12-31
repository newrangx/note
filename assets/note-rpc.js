/* 뉴랑 작업실 — Supabase RPC 전송 도우미 (Web Worker 경유)
   · 공개(publishable) 키만 쓴다. 실제 권한은 Supabase RLS·SECURITY DEFINER RPC가 통제한다.
   · SQL 미적용(404)·권한 오류 같은 실패 요청이 브라우저 콘솔에 빨간 에러로 찍히지 않도록
     fetch 를 작은 Web Worker 안에서 실행하고 결과만 받아온다.
   · window.NoteRPC.call(name, params) → Promise<data>
     실패하면 Error 에 status · code · message · notReady 를 붙여 reject 한다. */
(function (global) {
  'use strict';

  var SB_URL = 'https://ecwrolumnuajrkqmzeds.supabase.co';
  var SB_KEY = 'sb_publishable_GWhczqZ14Jir3UytthydNg_9BBUNhCD';

  var seq = 0;
  var pending = {};
  var worker = null;
  var workerDead = false;

  var WORKER_SRC = [
    'var U=' + JSON.stringify(SB_URL) + ',K=' + JSON.stringify(SB_KEY) + ';',
    'self.onmessage=function(e){',
    '  var d=e.data||{};',
    "  fetch(U+'/rest/v1/rpc/'+encodeURIComponent(d.name),{",
    "    method:'POST',",
    '    headers:{apikey:K,Authorization:"Bearer "+K,"Content-Type":"application/json",Accept:"application/json"},',
    '    body:JSON.stringify(d.body||{}),credentials:"omit",cache:"no-store"',
    '  }).then(function(r){',
    '    return r.text().then(function(t){ self.postMessage({id:d.id,ok:r.ok,status:r.status,text:t}); });',
    '  }).catch(function(){ self.postMessage({id:d.id,ok:false,status:0,text:"",network:true}); });',
    '};'
  ].join('\n');

  function makeError(message, status, code, notReady, network) {
    var e = new Error(message || 'request_failed');
    e.status = status || 0;
    e.code = code || '';
    e.notReady = !!notReady;
    e.network = !!network;
    return e;
  }

  function isNotReady(status, code, message) {
    if (status === 404) return true;
    if (code === 'PGRST202' || code === 'PGRST205' || code === '42P01' || code === '42883') return true;
    return /could not find the (function|table)|does not exist/i.test(message || '');
  }

  function handleResponse(res) {
    if (res.network) {
      throw makeError('network', 0, '', false, true);
    }
    var data = null;
    var text = res.text || '';
    if (text) {
      try { data = JSON.parse(text); } catch (e) { data = null; }
    }
    if (!res.ok) {
      var code = (data && data.code) ? String(data.code) : '';
      var message = (data && data.message) ? String(data.message) : ('HTTP ' + res.status);
      throw makeError(message, res.status, code, isNotReady(res.status, code, message), false);
    }
    return data;
  }

  function ensureWorker() {
    if (worker || workerDead) return worker;
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined' ||
        !global.URL || !global.URL.createObjectURL) {
      workerDead = true;
      return null;
    }
    try {
      var url = global.URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
      var w = new Worker(url);
      w.onmessage = function (ev) {
        var d = ev.data || {};
        var p = pending[d.id];
        if (!p) return;
        delete pending[d.id];
        try { p.resolve(handleResponse(d)); } catch (err) { p.reject(err); }
      };
      w.onerror = function () {
        workerDead = true;
        worker = null;
        Object.keys(pending).forEach(function (k) {
          var p = pending[k];
          delete pending[k];
          p.reject(makeError('worker_error', 0, '', false, false));
        });
      };
      worker = w;
    } catch (e) {
      workerDead = true;
      worker = null;
    }
    return worker;
  }

  /* Worker 를 못 쓰는 아주 오래된 브라우저용 대체 경로 */
  function callWithWindowFetch(name, body) {
    return fetch(SB_URL + '/rest/v1/rpc/' + encodeURIComponent(name), {
      method: 'POST',
      headers: {
        apikey: SB_KEY,
        Authorization: 'Bearer ' + SB_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify(body || {}),
      credentials: 'omit',
      cache: 'no-store'
    }).then(function (r) {
      return r.text().then(function (t) {
        return handleResponse({ ok: r.ok, status: r.status, text: t });
      });
    }, function () {
      throw makeError('network', 0, '', false, true);
    });
  }

  function call(name, body) {
    var w = ensureWorker();
    if (!w) return callWithWindowFetch(name, body);
    return new Promise(function (resolve, reject) {
      seq += 1;
      var id = seq;
      pending[id] = { resolve: resolve, reject: reject };
      try {
        w.postMessage({ id: id, name: name, body: body || {} });
      } catch (e) {
        delete pending[id];
        reject(makeError('post_failed', 0, '', false, false));
      }
    });
  }

  global.NoteRPC = { call: call, url: SB_URL };
})(window);
