# 뉴랑 작업실 (`note`)

디자인 · 제작 노트 · 기록 — 뉴랑마켓·뉴랑 디자인·글반장을 만들며 확인한 것을 정리하는 **정적 블로그**다.

- 라이브: <https://newrangx.github.io/note/>
- 저장소: <https://github.com/newrangx/note>
- 광고 0 · 서버 0. 방문 통계는 글반장과 분리된 GA4 별도 속성(`뉴랑 작업실`, `site.json`의 `ga4_id`)으로만 수집한다. GitHub Pages(`main` 브랜치 루트)가 `index.html`·`article/`·`assets/`를 그대로 서빙한다. 글을 쓰고 저장하면 **GitHub Actions(`.github/workflows/build.yml`)가 `build.py`를 자동 실행해 생성물을 커밋**한다(1~2분 뒤 라이브 반영).

## 웹 에디터(`app.pagescms.org`)로 고치기 — 3단계

PC 브라우저에서 파일을 직접 만지지 않고 글·제목·사진·사이트 이름을 바꾸는 방법이다. 설정 파일은 `.pages.yml`.

1. <https://app.pagescms.org> 를 열고 **Sign in with GitHub** → GitHub 계정 `newrangx` 로그인 → **Add repository / Connect repository** 에서 `newrangx/note` 선택(브랜치 `main`).
2. 왼쪽 **블로그 글** 에서 글을 고르거나 **새 글 쓰기** → 제목·주소 이름(slug)·카테고리·발행일시·요약·대표 사진을 채우고 **본문(마크다운)** 을 쓴다. 사진은 오른쪽 **사진함(Media)** 에 업로드(`posts/uploads/`)한 뒤 대표 사진은 **대표 사진** 칸에서 고르고, 본문 사진은 `![캡션](/posts/uploads/파일명.jpg "캡션 :: 출처 :: 원문링크")` 로 넣는다.
3. **Save** 를 누르면 끝. GitHub에 커밋이 생기고 → Actions `자동 빌드`가 `python3 build.py` → `chore: auto build site [skip ci]` 커밋 → Pages 재배포까지 자동으로 돈다.

- 사이트 이름·부제·설명·카테고리 목록·**상단 메뉴(`nav_links`)**는 **사이트 설정 (이름·설명)** 메뉴(`site.json`)에서 10초 만에 바꾼다. `nav_links`는 헤더 오른쪽 1줄 메뉴이고, 카테고리 필터 링크는 주소를 `./?cat=카테고리명`으로 적으면 홈에서 그 카테고리만 걸러 보여 준다.
- 이미지 업로드 경로는 `posts/uploads/` 이고, `build.py`는 `/posts/uploads/…` 경로와 기존 `posts/<slug>/…` 경로를 모두 읽어 `assets/img/<slug>/*.webp` 로 변환한다.
- `.pages.yml` 의 `settings.content.merge: true` 때문에 에디터가 모르는 `site.json` 키(`url`, `author`, `footer_links` 등)는 저장해도 보존된다.
- 자동 커밋에 `[skip ci]` 를 붙여 같은 워크플로가 다시 돌지 않는다(무한 루프 없음). GitHub Pages `main` 배포는 `[skip ci]` 와 무관하게 계속 배포된다.
- 홈 OG 카드(`assets/og/home.png`)는 Pretendard `.otf`(로컬 `.fonts/` 또는 `fonts/`)가 있을 때만 다시 만든다. Actions 러너에는 글꼴이 없어 기존 파일을 유지한다 — 사이트 이름을 바꿨는데 OG 카드 글씨만 남는 게 싫으면 `fonts/` 에 `Pretendard-ExtraBold.otf`·`Pretendard-Bold.otf`·`Pretendard-Regular.otf` 를 넣고 커밋한다.

## 다음 글 추가하는 법 (3단계 · 터미널에서 직접 쓸 때)

1. `posts/<slug>/` 폴더에 사진을 넣고, `posts/<slug>.md` 맨 위 머리말(`title`, `slug`, `category`, `date`, `description`, `dek`, `hero`, …)을 채운다.
2. 본문을 `## 섹션 제목`(번호·라벨 없이), 사진 `![대체텍스트](파일명 "캡션 :: 출처·라이선스 :: 원문링크")`, 복사 박스 `:::copy title="…" button="…" … :::` 문법으로 쓴다.
3. `python3 build.py` → `git add -A && git commit -m "글: …" && git push` 하면 목록·글 페이지·`sitemap.xml`·`rss.xml`까지 한 번에 갱신된다.

## 파일 구조

| 경로 | 내용 |
|---|---|
| `.pages.yml` | Pages CMS(웹 에디터) 설정 — 글 컬렉션·사이트 설정·사진함(`posts/uploads`) |
| `.github/workflows/build.yml` | `posts/**`·`site.json`·`build.py` 가 push 되면 `build.py` 실행 후 생성물 자동 커밋 |
| `posts/uploads/` | Pages CMS 사진함(업로드 원본). 빌드 때 `assets/img/<slug>/`로 WebP 변환 |
| `posts/<slug>.md` | 원고 데이터(머리말 + 본문). 여기를 고치고 다시 빌드한다 |
| `posts/<slug>/` | 원본 이미지(PNG/WebP). 빌드 때 `assets/img/<slug>/`로 WebP 변환 |
| `build.py` | WebP 최적화(최대 1280px·품질 80) · 글 HTML(소제목·한 줄 요약·함께 볼 수 있는 노트 썸네일 생성, 목차 없음) · 목록 · OG 이미지 · `sitemap.xml` · `robots.txt` · `rss.xml` 생성 |
| `site.json` | 사이트 이름·주소·GA4 측정 ID(`ga4_id`)·카테고리 순서·이미지 설정 |
| `index.html` | 메인 목록(생성물) |
| `article/<slug>/index.html` | 글 페이지(생성물) — `JSON-LD Article` + `BreadcrumbList` |
| `assets/style.css` · `assets/app.js` | 편집 디자인 스타일(화이트 바탕·차콜 본문·포인트 컬러 `#C93A22`·1px 헤어라인, spoqa.github.io 목록 리듬 참고) · 라이트 모드 고정(OS·브라우저 다크 모드에서도 항상 밝은 화면, `prefers-color-scheme` 자동 전환·수동 토글 없음) · 카테고리 필터 · 복사 버튼 |
| `assets/comments.css` · `comments.js` · `post-react.js` · `note-rpc.js` | 글 하단 자체 댓글(닉네임·비밀번호, 스팸 차단 4겹) — 평소엔 `댓글 남기기...` 1줄 초슬림 인라인 폼, 포커스·입력 시 펼침(닉네임·비밀번호 반반 1줄 + 취소·등록) · 공감(♥)·조회수 · Supabase RPC 전송(Web Worker 경유라 미적용 404도 콘솔 에러 없음) |
| `supabase/note_comments.sql` | 댓글·공감·조회수용 Supabase SQL(테이블 4 · RPC 9 · RLS) — Supabase SQL Editor에서 **1회** 실행 |
| `comments-admin/index.html` · `assets/comments-admin.js` | 댓글 관리 페이지(`/note/comments-admin/`) — `noindex`, sitemap·rss 제외, 대기·공개·숨김·삭제 |
| `assets/img/<slug>/*.webp` | 본문용 WebP(생성물) |
| `assets/og/` | Open Graph 대표 이미지 1200×630 — `home.png`, `<slug>.jpg`(생성물) |
| `sitemap.xml` · `robots.txt` · `rss.xml` | 검색·구독용(생성물) |
| `.nojekyll` | GitHub Pages 젤리빌 처리 끄기 |

## 원고 문법

```md
---
title: 글 제목
slug: my-post
category: POP·디자인        # site.json categories 중 하나 (새 이름을 쓰면 탭이 자동으로 생김)
date: 2026-12-29 09:00      # 최신순 정렬 · sitemap lastmod
description: 검색·OG 설명 (1~2문장)
dek: 목록 카드 설명 + 글 상단 '한 줄 요약' (한 문장)
hero: photo.webp            # posts/<slug>/ 안의 대표 사진
hero_alt: 대체텍스트
hero_caption: 대표 사진 캡션
hero_credit: AI 연출 이미지 (이해를 돕기 위한 연출)   # 'AI 연출'로 시작하면 배지가 붙는다
hero_position: 50% 0%       # 선택 — 16:10 크롭 기준점
tags: 태그1, 태그2
cta_title: 박스 제목 (비우면 버튼 문구로 대신)
cta_desc: 박스 한 줄 설명 (비우면 cta_note)
cta_label: 버튼 문구
cta_url: https://…
cta_note: 박스 아래 작은 안내
related: other-post-slug   # 선택 — 함께 볼 수 있는 노트(최대 2, 쉼표·목록). 비우면 최신 글 자동
fineprint: 글 맨 아래 작은 고지
---

## 섹션 제목
![대체텍스트](photo.webp "캡션 :: 출처·라이선스 :: https://원문링크")
문단은 빈 줄로 구분한다.
> 인용 첫 줄
> 인용 설명 줄
- 목록 항목
:::copy title="복붙용 프롬프트" button="프롬프트 복사"
…복사할 텍스트…
:::
```

- 카테고리 탭은 `site.json`의 `categories` 순서를 따르되, **글이 있는 카테고리만** 보인다. 글 0편인 탭은 나타나지 않는다.
- 사진은 `posts/<slug>/파일명`(기존 방식) 또는 `posts/uploads/파일명`(Pages CMS 업로드) 둘 다 된다 — 머리말 `hero`와 본문 `![…](…)` 모두에서 로컬 파일을 찾아 `assets/img/<slug>/*.webp` 로 바꿔 넣는다.
- 본문 사진은 캡션이 필요 없으면 일반 마크다운 `![대체텍스트](/posts/uploads/파일명.jpg)` 로 적어도 된다(캡션은 대체텍스트 그대로).
- **사진을 빈 줄로 이어 붙여 두면 자동으로 가로 갤러리가 된다**(원고에 아무 표시도 필요 없다). PC는 2열 그리드, 모바일(640px 이하)은 세로·정사각 두 장이면 2열 나란히·세 장 이상이면 가로 스와이프(옆 사진이 살짝 보이는 스크롤 스냅 + 점·`1 / 5` 표시). 비율 1.5 이상 가로로 넓은 도판만 이어진 줄은 한 장씩 본문 폭 그대로 둔다. 사진을 누르면 크게 보기(라이트박스, 좌우·키보드 ←/→·Esc, 갤러리 안에서는 이전/다음 넘김)가 열린다.
- 머리말은 PyYAML로 읽으므로 Pages CMS가 저장하는 따옴표·여러 줄·목록(`tags:` 블록) 형식과 ISO 날짜(`2026-12-29T09:00:00+09:00`)도 그대로 통한다.
- `:::` 블록 안의 내용은 그대로(줄바꿈 포함) 복사된다.
- 본문 맨 아래 CTA는 글당 **하나만** 두고 박스형 카드(제목·한 줄 설명·버튼)로 나온다(`cta_title`/`cta_desc`/`cta_label`/`cta_url`).
- `related`에 slug를 적으면 글 하단 `함께 볼 수 있는 노트`(썸네일 포함)에 그 글이 먼저 걸리고, 모자라면 다른 최신 글로 최대 2편까지 채운다.
- 검색 소유확인 메타는 `site.json`의 `verification.google`·`verification.naver`에 값을 넣으면 모든 페이지 `<head>`에 자동으로 들어간다.
- GA4 측정 ID는 `site.json`의 `ga4_id`(현재 `G-8WFNMJ2MPC`, 속성 `뉴랑 작업실`·스트림 `뉴랑 작업실 웹`)에 넣으면 모든 페이지 `<head>`에 gtag 스니펫이 들어간다. 글반장 속성(`G-EQPB5MSEZV`)과는 별도다.

## 댓글 · 공감 · 조회수 (Supabase 무료 플랜)

글 상세 페이지 하단에 **로그인 없이 닉네임·비밀번호로 쓰는 댓글**과 **공감(♥)·조회수**가 붙는다. 광고 없음. 데이터는 기존 프로젝트(`ecwrolumnuajrkqmzeds.supabase.co`, 공개 publishable 키)에 새로 만든 전용 테이블 4개(`note_comments` · `note_comment_settings` · `note_post_stats` · `note_post_likes`)에만 저장한다. `dashboard_state`·글반장 테이블은 건드리지 않는다.

**처음 한 번 (사용자 할 일)**

1. Supabase Dashboard → 해당 프로젝트 → **SQL Editor → New query**.
2. `supabase/note_comments.sql` 전체를 붙여넣고, 맨 위 ★ 표시된 `'여기에_원하는_관리자_비밀번호'` **한 곳만** 본인 비밀번호로 바꾼 뒤 **Run**.
3. 끝. 별도 배포·빌드 없이 몇 초 뒤 댓글·공감·조회수가 작동한다(스키마 캐시는 SQL 끝의 `notify pgrst`로 새로고침).

- SQL을 실행하기 전에는 페이지에 콘솔 에러 없이 댓글 칸에 `댓글 기능을 준비 중이에요.`만 보이고, 공감·조회수 영역은 조용히 숨겨진다.
- 관리자 페이지: <https://newrangx.github.io/note/comments-admin/> (`noindex,nofollow`, `sitemap.xml`·`rss.xml`·`robots.txt`에서 제외). SQL에 넣은 관리자 비밀번호로 들어가 `확인 대기(pending)` 댓글을 **공개(승인)·숨김·삭제**한다. 비밀번호는 DB에 bcrypt 해시로만 저장하고, 검증은 RPC가 서버에서 한다.
- 스팸 차단 4겹: ① 숨은 허니팟 칸(`website`) ② 페이지 로드 3초 이내 제출 차단 + 같은 브라우저·같은 닉네임·같은 글 60초 연속 등록 제한(서버 RPC도 확인) ③ 링크·단축 URL·전화번호·도박·대출·성인·수익보장·홍보 문구 필터 → 의심은 `pending`(공개 목록에서 제외), 명백한 불법 조합은 자동 차단 ④ 댓글 비밀번호도 bcrypt 해시 저장·비교.
- RPC 9종: `note_list_comments` · `note_add_comment` · `note_delete_comment` · `note_admin_list_comments` · `note_admin_set_status` · `note_admin_delete_comment` · `note_get_post_stats` · `note_hit_view` · `note_toggle_like`. 내부 함수(`note_norm`·`note_spam_reasons`·`note_admin_guard`)는 anon 실행 권한 회수.
- 조회수는 같은 브라우저 세션(`sessionStorage`)에서 1번만 +1, 공감은 브라우저에 저장한 방문자 ID의 SHA-256 해시로 중복을 막고 다시 누르면 해제한다.

## 커스텀 도메인 연결 (예: `newrang.com`)

1. 도메인 DNS에 `A` 레코드 4개(`185.199.108.153` · `185.199.109.153` · `185.199.110.153` · `185.199.111.153`) 또는 `www`용 `CNAME` `newrangx.github.io`를 넣는다.
2. 저장소 루트에 `CNAME` 파일(내용 한 줄 `newrang.com`)을 추가해 push하고, GitHub 저장소 Settings → Pages → Custom domain에 같은 주소를 넣은 뒤 **Enforce HTTPS**를 켠다.
3. `site.json`의 `url`을 `https://newrang.com/`으로 바꾸고 `python3 build.py`를 다시 돌려 커밋한다. (지금은 `CNAME` 파일이 없어 `github.io` 주소로 바로 열린다.)

## 빌드 환경

- Python 3.9+ · Pillow(`pip install pillow`) · PyYAML(`pip install pyyaml`, 없으면 한 줄 `key: value` 머리말만 읽는 예전 방식으로 떨어진다). 표준 라이브러리 외 다른 패키지 없음.
- Pretendard는 CDN(`cdn.jsdelivr.net`)에서 불러온다. 홈 OG 카드(`assets/og/home.png`)를 다시 만들 때만 시스템에 Pretendard `.otf`가 있으면 글꼴을 재사용한다(없으면 기존 파일 유지).

## 글 2편 메모 (2026-12-29 첫 발행)

| 글 | 카테고리 | 사진 | CTA |
|---|---|---|---|
| `article/pop-lettering-origin/` — 김밥집 둥근 글씨, 원래 미국 슈퍼마켓에서 시작됐다 | POP·디자인 | 21장 (퍼블릭 도메인·CC 실사 15 + AI 연출 6) | POP 글씨 메이커 → `pop-studio/` |
| `article/math4-playground/` — 초등 수학 문제집 대신, AI로 만든 우리 아이 수학 놀이터 | AI·만들기 | 7장 (체험판 화면 캡처 5 + 카드뉴스 2) | 초등 4학년 체험판 → `math4/demo.html` |

### 이미지 출처

- **1호**: `repo/pop-origin/safe.html`의 업로드용 안전 버전(퍼블릭 도메인 9 + Wikimedia Commons CC 6 + AI 연출 6)을 그대로 옮겼다. 저작자·라이선스·원문 링크는 각 캡션과 `CREDITS.md`(상위 `pop-origin`)에 있다. **저작권 위험 21장(아이디어스·크몽·언론·개인 블로그·포트폴리오)은 한 장도 쓰지 않았고, 경로 참조도 0건이다.**
- **2호**: 실제 체험판(`math4/demo.html`) 캡처 5장(`shot_home`·`shot_lab`·`shot_play`·`shot_reward`·`shot_shop`)과 카드뉴스 2장(`math4_carousel_04`·`_07`). 익명 체험 모드라 실명은 없다.
