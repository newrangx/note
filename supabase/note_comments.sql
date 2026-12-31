-- ============================================================================
-- 뉴랑 작업실(note) 자체 댓글 · 공감 · 조회수 — Supabase 적용 SQL (한 번만 실행)
-- ----------------------------------------------------------------------------
-- 실행 방법
--   1) Supabase Dashboard → 프로젝트(ecwrolumnuajrkqmzeds) → SQL Editor → New query
--   2) 이 파일 전체를 붙여넣고, 아래 ★ 한 곳의 비밀번호를 본인만 아는 값으로 바꾼다
--        ★ '여기에_원하는_관리자_비밀번호'  →  예: 'nyrang-admin-7f3k'
--   3) Run (Ctrl+Enter)
--
--   · 여러 번 실행해도 안전합니다(idempotent).
--   · 기존 테이블(dashboard_state, quote_comments 등)은 건드리지 않고
--     이 기능 전용 테이블 4개(note_comments · note_comment_settings ·
--     note_post_stats · note_post_likes)와 함수만 새로 만듭니다.
--   · 나중에 관리자 비밀번호를 바꾸려면 맨 아래 [비밀번호 변경] 블록을 실행하세요.
--   · 비밀번호는 평문으로 저장하지 않습니다(bcrypt 해시). 댓글 비밀번호도 해시.
-- ============================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
set search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 1) 테이블
-- ----------------------------------------------------------------------------
create table if not exists public.note_comments (
  id            bigint generated always as identity primary key,
  slug          text        not null,
  nickname      text        not null,
  body          text        not null,
  password_hash text        not null,
  status        text        not null default 'approved'
                            check (status in ('approved', 'pending', 'hidden')),
  spam_reason   text        not null default '',
  client_token  text        not null default '',
  ip_hash       text        not null default '',
  created_at    timestamptz not null default now()
);

create index if not exists note_comments_slug_idx   on public.note_comments (slug, status, created_at);
create index if not exists note_comments_status_idx on public.note_comments (status, created_at desc);
create index if not exists note_comments_rate_idx   on public.note_comments (client_token, slug, created_at desc);
create index if not exists note_comments_ip_idx     on public.note_comments (ip_hash, created_at desc);

-- 관리자 비밀번호 해시 등 설정 (비공개: 정책 없음 + 권한 회수 → RPC로만 접근)
create table if not exists public.note_comment_settings (
  key        text primary key,
  value      text        not null,
  updated_at timestamptz not null default now()
);

-- 글별 조회수·공감 수 (비공개: RPC로만 읽고 쓴다)
create table if not exists public.note_post_stats (
  slug       text        primary key,
  views      bigint      not null default 0 check (views >= 0),
  likes      bigint      not null default 0 check (likes >= 0),
  updated_at timestamptz not null default now()
);

-- 같은 사람(방문자 해시)이 같은 글에 공감을 두 번 못 누르게 (누르면 토글 해제)
create table if not exists public.note_post_likes (
  slug         text        not null,
  visitor_hash text        not null,
  created_at   timestamptz not null default now(),
  primary key (slug, visitor_hash)
);
create index if not exists note_post_likes_slug_idx on public.note_post_likes (slug);

-- ----------------------------------------------------------------------------
-- 2) 권한·RLS — 직접 insert/update/delete 전면 차단, 공개 읽기는 approved만
-- ----------------------------------------------------------------------------
alter table public.note_comments enable row level security;
alter table public.note_comment_settings enable row level security;
alter table public.note_post_stats enable row level security;
alter table public.note_post_likes enable row level security;

revoke all on table public.note_comments from public, anon, authenticated;
revoke all on table public.note_comment_settings from public, anon, authenticated;
revoke all on table public.note_post_stats from public, anon, authenticated;
revoke all on table public.note_post_likes from public, anon, authenticated;
revoke all on sequence public.note_comments_id_seq from public, anon, authenticated;

-- 공개 읽기: approved 행만, 비밀번호 해시·토큰·IP 해시 컬럼은 권한 자체를 주지 않는다
drop policy if exists note_comments_read on public.note_comments;
create policy note_comments_read on public.note_comments
  for select to anon, authenticated
  using (status = 'approved');

grant select (id, slug, nickname, body, status, created_at)
  on public.note_comments to anon, authenticated;

-- note_comment_settings · note_post_stats · note_post_likes 는 정책도 권한도 없다
-- → SECURITY DEFINER 함수만 읽고 쓴다(직접 insert/update/delete 전면 차단).

-- ----------------------------------------------------------------------------
-- 3) 관리자 초기 비밀번호 (★ 이 블록의 한 곳만 바꾸면 됩니다)
--    · 처음 실행할 때만 저장합니다. 이미 설정돼 있으면 덮어쓰지 않습니다.
--    · 초기값 그대로 실행하면 관리자 로그인이 막혀 있고, 아래 ★ 를 바꿔 다시 실행하면
--      그 비밀번호로 바뀝니다(초기값 상태일 때만).
-- ----------------------------------------------------------------------------
do $admin$
declare
  v_new_pw text := '여기에_원하는_관리자_비밀번호';   -- ★ 이 한 곳만 본인만 아는 비밀번호로 (4자 이상)
  v_hash   text;
begin
  select value into v_hash
    from public.note_comment_settings
   where key = 'admin_password_hash';

  if v_hash is null then
    insert into public.note_comment_settings (key, value)
    values ('admin_password_hash', crypt(v_new_pw, gen_salt('bf', 10)));
    insert into public.note_comment_settings (key, value)
    values ('admin_password_is_default', case when v_new_pw ~ '^여기에' then '1' else '0' end);
  elsif exists (
    select 1 from public.note_comment_settings
     where key = 'admin_password_is_default' and value = '1'
  ) and v_new_pw !~ '^여기에' then
    update public.note_comment_settings
       set value = crypt(v_new_pw, gen_salt('bf', 10)), updated_at = now()
     where key = 'admin_password_hash';
    update public.note_comment_settings
       set value = '0', updated_at = now()
     where key = 'admin_password_is_default';
  end if;
end
$admin$;

-- ----------------------------------------------------------------------------
-- 4) 내부 도우미 함수
-- ----------------------------------------------------------------------------

-- 문자열 정규화: 유니코드 NFKC(전각→반각) + 소문자 + 공백·제어문자 제거
create or replace function public.note_norm(p_text text)
returns text
language sql
immutable
set search_path = public
as $fn$
  select lower(regexp_replace(
           translate(
             normalize(coalesce(p_text, ''), NFKC),
             chr(8203) || chr(8204) || chr(8205) || chr(8206) || chr(8207) ||
             chr(65279) || chr(8232) || chr(8233) || chr(160),
             ''
           ),
           '\s+', '', 'g'
         ));
$fn$;

-- 스팸 의심 사유 목록(없으면 빈 배열).  link / contact / phone / illegal / promo / nickname
create or replace function public.note_spam_reasons(p_nickname text, p_body text)
returns text[]
language plpgsql
immutable
set search_path = public
as $fn$
declare
  t text := public.note_norm(p_body);
  n text := public.note_norm(p_nickname);
  r text[] := array[]::text[];
begin
  if t = '' then
    return r;
  end if;

  -- 1) 링크·도메인·단축 URL
  if t ~ '(https?://|www\.|[a-z0-9-]+\.(com|net|org|kr|io|co|ly|me|ee|cc|link|click|site|store|shop|xyz|top|club|online|vip|win|bet|pro|info|biz|icu|buzz|live|app|dev|tk|ml|ga|cf|gq|pw|ws|ru|cn)([^a-z0-9]|$))'
     or t ~ '(bit\.ly|tinyurl|t\.me|goo\.gl|is\.gd|ow\.ly|cutt\.ly|linktr\.ee|open\.kakao|kakao\.com|talk\.kakao)'
     or n ~ '(https?://|www\.|[a-z0-9-]+\.(com|net|kr|ly|me)|t\.me|bit\.ly)'
  then
    r := array_append(r, 'link');
  end if;

  -- 2) 연락처·메신저 유도
  if t ~ '(텔레그램|텔레(문의|아이디|id|방|주소|연락)|오픈카톡|오픈채팅|카톡|카카오톡|카카오채널|위챗|wechat|왓츠앱|whatsapp|(^|[^가-힣])라인(아이디|id|추가|문의|연락)|line(id|아이디|추가|문의))'
  then
    r := array_append(r, 'contact');
  end if;

  -- 3) 전화번호
  if t ~ '(01[016789]|02|0[3-6][0-9]|070|080)[-.]?[0-9]{3,4}[-.]?[0-9]{4}'
     or n ~ '(01[016789]|02|0[3-6][0-9]|070|080)[-.]?[0-9]{3,4}[-.]?[0-9]{4}'
  then
    r := array_append(r, 'phone');
  end if;

  -- 4) 불법·도박·대출·성인·유흥
  if t ~ '(도박|카지노|바카라|토토|스포츠토토|먹튀|슬롯머신|슬롯게임|홀덤|룰렛|머니게임|야동|야사|음란|조건만남|출장마사지|성매매|성인(사이트|방|용품|웹툰|광고|커뮤니티|채팅|만남)|사채|대출|급전|일수대출|대포통장|보이스피싱|마약|총판|불법(사이트|광고)|유흥|오피($|[^스])|안마시술|키스방|휴게텔)'
  then
    r := array_append(r, 'illegal');
  end if;

  -- 5) 수익·코인·홍보·쿠폰
  if t ~ '(수익보장|수익률|고수익|주식리딩|리딩방|비트코인|가상화폐|알트코인|선물거래|자동매매|코인리딩|급등주|세력주|부업|재택알바|문자알바|투잡|가입코드|추천인|레퍼럴|무료상담|무료체험|최저가|할인코드|쿠폰코드|공동구매|위탁판매|홍보문의|광고문의|제휴문의|투자유치|원금보장|단기수익)'
  then
    r := array_append(r, 'promo');
  end if;

  -- 6) 닉네임 자체가 광고 문구
  if n ~ '(카지노|바카라|토토|대출|텔레그램|카톡|오픈채팅|수익|부업|홍보|광고|쿠폰|최저가|가입)' then
    r := array_append(r, 'nickname');
  end if;

  return r;
end;
$fn$;

-- 관리자 비밀번호 확인(맞으면 통과, 아니면 예외)
create or replace function public.note_admin_guard(p_password text)
returns void
language plpgsql
stable
security definer
set search_path = public, extensions
as $fn$
declare
  v_hash text;
  v_def  text;
begin
  if p_password is null or p_password = '' then
    raise exception 'unauthorized' using errcode = '28000';
  end if;

  select value into v_hash from public.note_comment_settings where key = 'admin_password_hash';
  if v_hash is null then
    raise exception 'admin_not_set' using errcode = '28000';
  end if;

  select value into v_def from public.note_comment_settings where key = 'admin_password_is_default';
  if v_def = '1' then
    raise exception 'admin_password_default' using errcode = '28000';
  end if;

  if crypt(p_password, v_hash) <> v_hash then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 5) 공개 RPC 6종
-- ----------------------------------------------------------------------------

-- 5-1) 승인된 댓글 목록
create or replace function public.note_list_comments(p_slug text)
returns table (id bigint, nickname text, body text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $fn$
  select x.id, x.nickname, x.body, x.created_at
    from (
      select c.id, c.nickname, c.body, c.created_at
        from public.note_comments c
       where c.slug = btrim(coalesce(p_slug, ''))
         and c.status = 'approved'
       order by c.created_at desc
       limit 200
    ) x
   order by x.created_at asc;
$fn$;

-- 5-2) 댓글 등록 (허니팟 · 3초 · 속도 제한 · 중복 · 스팸 필터 · bcrypt 해시)
create or replace function public.note_add_comment(
  p_slug         text,
  p_nickname     text,
  p_body         text,
  p_password     text,
  p_honeypot     text default '',
  p_client_token text default '',
  p_elapsed_ms   integer default 9999
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_slug      text;
  v_nick      text;
  v_body      text;
  v_pw        text;
  v_token     text;
  v_retry     integer;
  v_reasons   text[];
  v_reason    text;
  v_status    text;
  v_row       public.note_comments;
  v_headers   jsonb;
  v_ip        text;
  v_ip_hash   text;
begin
  -- (1겹) 허니팟: 사람에겐 안 보이는 칸에 값이 있으면 조용히 성공한 척 버린다
  if coalesce(btrim(p_honeypot), '') <> '' then
    return jsonb_build_object('ok', true, 'status', 'discarded');
  end if;

  -- (2겹) 너무 빠른 제출: 페이지 로드 3초 이내
  if p_elapsed_ms is not null and p_elapsed_ms < 3000 then
    return jsonb_build_object('ok', false, 'error', 'too_fast', 'retry_after', 3);
  end if;

  v_slug := btrim(coalesce(p_slug, ''));
  if v_slug !~ '^[a-z0-9][a-z0-9-]{0,80}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_slug');
  end if;

  v_nick := btrim(regexp_replace(coalesce(p_nickname, ''), '\s+', ' ', 'g'));
  v_body := btrim(coalesce(p_body, ''));
  v_pw   := coalesce(p_password, '');

  if char_length(v_nick) < 1 or char_length(v_nick) > 20 then
    return jsonb_build_object('ok', false, 'error', 'invalid_nickname');
  end if;
  if char_length(v_body) < 2 or char_length(v_body) > 500 then
    return jsonb_build_object('ok', false, 'error', 'invalid_body');
  end if;
  if char_length(v_pw) < 4 or char_length(v_pw) > 64 then
    return jsonb_build_object('ok', false, 'error', 'invalid_password');
  end if;

  v_token := left(btrim(coalesce(p_client_token, '')), 64);
  if char_length(v_token) < 8 then
    return jsonb_build_object('ok', false, 'error', 'invalid_token');
  end if;

  -- (2겹) 서버 속도 제한: 같은 브라우저 토큰·같은 닉네임으로 같은 글에 60초 내 재등록 차단
  select ceil(extract(epoch from (c.created_at + interval '60 seconds' - now())))::integer
    into v_retry
    from public.note_comments c
   where c.slug = v_slug
     and (c.client_token = v_token or lower(c.nickname) = lower(v_nick))
     and c.created_at > now() - interval '60 seconds'
   order by c.created_at desc
   limit 1;
  if v_retry is not null then
    return jsonb_build_object('ok', false, 'error', 'rate', 'retry_after', greatest(1, v_retry));
  end if;

  -- 같은 토큰이 10분에 5건을 넘기면 차단(여러 글 도배 방지)
  if (select count(*) from public.note_comments c
       where c.client_token = v_token
         and c.created_at > now() - interval '10 minutes') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'rate', 'retry_after', 60);
  end if;

  -- 같은 내용 도배 차단 (최근 10분)
  if exists (
    select 1 from public.note_comments c
     where c.body = v_body
       and c.created_at > now() - interval '10 minutes'
  ) then
    return jsonb_build_object('ok', false, 'error', 'duplicate');
  end if;

  -- IP 해시 기준 제한(가능할 때만): 같은 IP에서 10분에 10건 초과 차단
  v_ip := '';
  begin
    v_headers := coalesce(current_setting('request.headers', true), '{}')::jsonb;
    v_ip := coalesce(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1), '');
  exception when others then
    v_ip := '';
  end;
  if v_ip <> '' then
    v_ip_hash := md5(v_ip || '|note_comments');
    if (select count(*) from public.note_comments c
         where c.ip_hash = v_ip_hash
           and c.created_at > now() - interval '10 minutes') >= 10 then
      return jsonb_build_object('ok', false, 'error', 'rate', 'retry_after', 120);
    end if;
  end if;

  -- (3겹) 링크·불법·홍보 필터 → 의심되면 pending(관리자 확인 대기), 명백한 불법 광고는 차단
  v_reasons := public.note_spam_reasons(v_nick, v_body);

  if ('illegal' = any(v_reasons)
        and ('link' = any(v_reasons) or 'contact' = any(v_reasons) or 'phone' = any(v_reasons)))
     or ('promo' = any(v_reasons) and 'contact' = any(v_reasons))
     or ('illegal' = any(v_reasons) and 'promo' = any(v_reasons))
     or ('phone' = any(v_reasons) and ('contact' = any(v_reasons) or 'link' = any(v_reasons)))
  then
    return jsonb_build_object('ok', false, 'error', 'blocked');
  end if;

  v_status := case when cardinality(v_reasons) = 0 then 'approved' else 'pending' end;
  v_reason := array_to_string(v_reasons, ',');

  -- (4겹) 비밀번호는 bcrypt 해시로만 저장
  insert into public.note_comments
    (slug, nickname, body, password_hash, status, spam_reason, client_token, ip_hash)
  values
    (v_slug, v_nick, v_body, crypt(v_pw, gen_salt('bf', 10)), v_status, v_reason, v_token, coalesce(v_ip_hash, ''))
  returning * into v_row;

  if v_status = 'approved' then
    return jsonb_build_object(
      'ok', true,
      'status', 'approved',
      'comment', jsonb_build_object(
        'id', v_row.id,
        'nickname', v_row.nickname,
        'body', v_row.body,
        'created_at', v_row.created_at
      )
    );
  end if;

  return jsonb_build_object('ok', true, 'status', 'pending', 'reason', v_reason);
end;
$fn$;

-- 5-3) 댓글 삭제 (작성자 비밀번호 확인)
create or replace function public.note_delete_comment(p_id bigint, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_row public.note_comments;
begin
  select * into v_row from public.note_comments where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if coalesce(p_password, '') = ''
     or crypt(p_password, v_row.password_hash) <> v_row.password_hash then
    return jsonb_build_object('ok', false, 'error', 'wrong_password');
  end if;

  delete from public.note_comments where id = p_id;
  return jsonb_build_object('ok', true);
end;
$fn$;

-- 5-4) 관리자: 댓글 전체 목록(상태 필터)
create or replace function public.note_admin_list_comments(
  p_password text,
  p_status   text default null
)
returns table (
  id          bigint,
  slug        text,
  nickname    text,
  body        text,
  status      text,
  spam_reason text,
  created_at  timestamptz
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $fn$
begin
  perform public.note_admin_guard(p_password);

  return query
    select c.id, c.slug, c.nickname, c.body, c.status, c.spam_reason, c.created_at
      from public.note_comments c
     where p_status is null or p_status = '' or c.status = p_status
     order by c.created_at desc
     limit 500;
end;
$fn$;

-- 5-5) 관리자: 상태 변경(공개 approved · 대기 pending · 숨김 hidden)
create or replace function public.note_admin_set_status(
  p_password text,
  p_id       bigint,
  p_status   text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
begin
  perform public.note_admin_guard(p_password);

  if p_status is null or p_status not in ('approved', 'pending', 'hidden') then
    return jsonb_build_object('ok', false, 'error', 'invalid_status');
  end if;

  update public.note_comments set status = p_status where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  return jsonb_build_object('ok', true, 'id', p_id, 'status', p_status);
end;
$fn$;

-- 5-6) 관리자: 댓글 완전 삭제
create or replace function public.note_admin_delete_comment(
  p_password text,
  p_id       bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
begin
  perform public.note_admin_guard(p_password);

  delete from public.note_comments where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  return jsonb_build_object('ok', true, 'id', p_id);
end;
$fn$;

-- 5-7) 글 조회수·공감 — 읽기
create or replace function public.note_get_post_stats(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $fn$
  select jsonb_build_object(
    'ok', true,
    'views', coalesce((select s.views from public.note_post_stats s where s.slug = btrim(coalesce(p_slug, ''))), 0),
    'likes', coalesce((select s.likes from public.note_post_stats s where s.slug = btrim(coalesce(p_slug, ''))), 0)
  );
$fn$;

-- 5-8) 글 조회수 +1 (프론트엔드 sessionStorage 로 같은 세션 1회만 호출)
create or replace function public.note_hit_view(p_slug text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_slug  text := btrim(coalesce(p_slug, ''));
  v_views bigint;
  v_likes bigint;
begin
  if v_slug !~ '^[a-z0-9][a-z0-9-]{0,80}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_slug');
  end if;

  insert into public.note_post_stats (slug, views, likes, updated_at)
  values (v_slug, 1, 0, now())
  on conflict (slug) do update
     set views = public.note_post_stats.views + 1, updated_at = now()
  returning public.note_post_stats.views, public.note_post_stats.likes into v_views, v_likes;

  return jsonb_build_object('ok', true, 'views', v_views, 'likes', v_likes);
end;
$fn$;

-- 5-9) 공감(좋아요) 토글 — 방문자 ID의 SHA-256 해시로 중복 방지, 다시 누르면 해제
create or replace function public.note_toggle_like(p_slug text, p_visitor_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $fn$
declare
  v_slug  text := btrim(coalesce(p_slug, ''));
  v_vid   text := btrim(coalesce(p_visitor_id, ''));
  v_hash  text;
  v_liked boolean;
  v_views bigint;
  v_likes bigint;
begin
  if v_slug !~ '^[a-z0-9][a-z0-9-]{0,80}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_slug');
  end if;
  if char_length(v_vid) < 8 or char_length(v_vid) > 128 then
    return jsonb_build_object('ok', false, 'error', 'invalid_visitor');
  end if;

  v_hash := encode(sha256(convert_to(v_vid, 'UTF8')), 'hex');

  insert into public.note_post_likes (slug, visitor_hash)
  values (v_slug, v_hash)
  on conflict (slug, visitor_hash) do nothing;

  if found then
    v_liked := true;
    insert into public.note_post_stats (slug, views, likes, updated_at)
    values (v_slug, 0, 1, now())
    on conflict (slug) do update
       set likes = public.note_post_stats.likes + 1, updated_at = now()
    returning public.note_post_stats.views, public.note_post_stats.likes into v_views, v_likes;
  else
    v_liked := false;
    delete from public.note_post_likes
     where slug = v_slug and visitor_hash = v_hash;
    update public.note_post_stats
       set likes = greatest(0, likes - 1), updated_at = now()
     where slug = v_slug
    returning views, likes into v_views, v_likes;
    if v_views is null then
      insert into public.note_post_stats (slug, views, likes)
      values (v_slug, 0, 0)
      on conflict (slug) do nothing;
      v_views := 0;
      v_likes := 0;
    end if;
  end if;

  return jsonb_build_object('ok', true, 'views', v_views, 'likes', v_likes, 'liked', v_liked);
end;
$fn$;

-- ----------------------------------------------------------------------------
-- 6) 함수 실행 권한 — 공개 RPC 9종만 anon·authenticated 에 허용, 내부 함수는 회수
-- ----------------------------------------------------------------------------
revoke all on function public.note_norm(text) from public, anon, authenticated;
revoke all on function public.note_spam_reasons(text, text) from public, anon, authenticated;
revoke all on function public.note_admin_guard(text) from public, anon, authenticated;

revoke all on function public.note_list_comments(text) from public;
revoke all on function public.note_add_comment(text, text, text, text, text, text, integer) from public;
revoke all on function public.note_delete_comment(bigint, text) from public;
revoke all on function public.note_admin_list_comments(text, text) from public;
revoke all on function public.note_admin_set_status(text, bigint, text) from public;
revoke all on function public.note_admin_delete_comment(text, bigint) from public;
revoke all on function public.note_get_post_stats(text) from public;
revoke all on function public.note_hit_view(text) from public;
revoke all on function public.note_toggle_like(text, text) from public;

grant execute on function public.note_list_comments(text) to anon, authenticated;
grant execute on function public.note_add_comment(text, text, text, text, text, text, integer) to anon, authenticated;
grant execute on function public.note_delete_comment(bigint, text) to anon, authenticated;
grant execute on function public.note_admin_list_comments(text, text) to anon, authenticated;
grant execute on function public.note_admin_set_status(text, bigint, text) to anon, authenticated;
grant execute on function public.note_admin_delete_comment(text, bigint) to anon, authenticated;
grant execute on function public.note_get_post_stats(text) to anon, authenticated;
grant execute on function public.note_hit_view(text) to anon, authenticated;
grant execute on function public.note_toggle_like(text, text) to anon, authenticated;

-- PostgREST 스키마 캐시 새로고침(새 함수가 바로 보이게)
notify pgrst, 'reload schema';

-- ============================================================================
-- [비밀번호 변경] 나중에 관리자 비밀번호를 바꿀 때: 아래 두 줄의 '새비밀번호'만
-- 바꿔서 SQL Editor에서 실행하세요 (주석을 풀고).
-- ----------------------------------------------------------------------------
-- update public.note_comment_settings
--    set value = crypt('새비밀번호', gen_salt('bf', 10)), updated_at = now()
--  where key = 'admin_password_hash';
-- update public.note_comment_settings
--    set value = '0', updated_at = now()
--  where key = 'admin_password_is_default';
-- ============================================================================
reset search_path;
