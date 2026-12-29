# 뉴랑 저널 (`newrang-journal`)

디자인 · 굿즈 · 문장 노트 — 뉴랑 디자인·뉴랑마켓·글반장을 만들며 확인한 것을 정리하는 **정적 매거진 블로그**다.

- 라이브: <https://newrangx.github.io/newrang-journal/>
- 저장소: <https://github.com/newrangx/newrang-journal>
- 광고 0 · 추적 스크립트 0 · 서버 0. GitHub Pages(`main` 브랜치 루트)가 `index.html`·`article/`·`assets/`를 그대로 서빙한다. 자동 빌드(Actions) 없음 — 글을 쓰고 `build.py`를 돌린 결과물을 커밋한다.

## 다음 글 추가하는 법 (3단계)

1. `posts/<slug>/` 폴더에 사진을 넣고, `posts/<slug>.md` 맨 위 머리말(`title`, `slug`, `category`, `date`, `description`, `dek`, `hero`, …)을 채운다.
2. 본문을 `## 01 정의 — 섹션 제목`, 사진 `![대체텍스트](파일명 "캡션 :: 출처·라이선스 :: 원문링크")`, 복사 박스 `:::copy title="…" button="…" … :::` 문법으로 쓴다.
3. `python3 build.py` → `git add -A && git commit -m "글: …" && git push` 하면 목록·글 페이지·`sitemap.xml`·`rss.xml`까지 한 번에 갱신된다.

## 파일 구조

| 경로 | 내용 |
|---|---|
| `posts/<slug>.md` | 원고 데이터(머리말 + 본문). 여기를 고치고 다시 빌드한다 |
| `posts/<slug>/` | 원본 이미지(PNG/WebP). 빌드 때 `assets/img/<slug>/`로 WebP 변환 |
| `build.py` | WebP 최적화(최대 1280px·품질 80) · 글 HTML · 목록 · OG 이미지 · `sitemap.xml` · `robots.txt` · `rss.xml` 생성 |
| `site.json` | 사이트 이름·주소·카테고리 순서·이미지 설정 |
| `index.html` | 메인 목록(생성물) |
| `article/<slug>/index.html` | 글 페이지(생성물) — `JSON-LD Article` + `BreadcrumbList` |
| `assets/style.css` · `assets/app.js` | 편집 디자인 스타일 · 테마 토글 · 카테고리 필터 · 복사 버튼 |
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
dek: 목록·글 상단에 붙는 리드 문단
hero: photo.webp            # posts/<slug>/ 안의 대표 사진
hero_alt: 대체텍스트
hero_caption: 대표 사진 캡션
hero_credit: AI 연출 이미지 (이해를 돕기 위한 연출)   # 'AI 연출'로 시작하면 배지가 붙는다
hero_position: 50% 0%       # 선택 — 16:10 크롭 기준점
tags: 태그1, 태그2
cta_label: 버튼 문구 →
cta_url: https://…
cta_note: 버튼 아래 한 줄 안내
fineprint: 글 맨 아래 작은 고지
---

## 01 정의 — 섹션 제목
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
- `:::` 블록 안의 내용은 그대로(줄바꿈 포함) 복사된다.
- 본문 맨 아래 CTA 버튼은 글당 **하나만** 둔다(`cta_label`/`cta_url`).

## 커스텀 도메인 연결 (예: `newrang.com`)

1. 도메인 DNS에 `A` 레코드 4개(`185.199.108.153` · `185.199.109.153` · `185.199.110.153` · `185.199.111.153`) 또는 `www`용 `CNAME` `newrangx.github.io`를 넣는다.
2. 저장소 루트에 `CNAME` 파일(내용 한 줄 `newrang.com`)을 추가해 push하고, GitHub 저장소 Settings → Pages → Custom domain에 같은 주소를 넣은 뒤 **Enforce HTTPS**를 켠다.
3. `site.json`의 `url`을 `https://newrang.com/`으로 바꾸고 `python3 build.py`를 다시 돌려 커밋한다. (지금은 `CNAME` 파일이 없어 `github.io` 주소로 바로 열린다.)

## 빌드 환경

- Python 3.9+ · Pillow(`pip install pillow`), 표준 라이브러리 외 다른 패키지 없음.
- Pretendard는 CDN(`cdn.jsdelivr.net`)에서 불러온다. 홈 OG 카드(`assets/og/home.png`)를 다시 만들 때만 시스템에 Pretendard `.otf`가 있으면 글꼴을 재사용한다(없으면 기존 파일 유지).

## 글 2편 메모 (2026-12-29 첫 발행)

| 글 | 카테고리 | 사진 | CTA |
|---|---|---|---|
| `article/pop-lettering-origin/` — 김밥집 둥근 글씨, 원래 미국 슈퍼마켓에서 시작됐다 | POP·디자인 | 21장 (퍼블릭 도메인·CC 실사 15 + AI 연출 6) | POP 글씨 메이커 → `pop-studio/` |
| `article/math4-playground/` — 초등 수학 문제집 대신, AI로 만든 우리 아이 수학 놀이터 | AI·만들기 | 7장 (체험판 화면 캡처 5 + 카드뉴스 2) | 초등 4학년 체험판 → `math4/demo.html` |

### 이미지 출처

- **1호**: `repo/pop-origin/safe.html`의 업로드용 안전 버전(퍼블릭 도메인 9 + Wikimedia Commons CC 6 + AI 연출 6)을 그대로 옮겼다. 저작자·라이선스·원문 링크는 각 캡션과 `CREDITS.md`(상위 `pop-origin`)에 있다. **저작권 위험 21장(아이디어스·크몽·언론·개인 블로그·포트폴리오)은 한 장도 쓰지 않았고, 경로 참조도 0건이다.**
- **2호**: 실제 체험판(`math4/demo.html`) 캡처 5장(`shot_home`·`shot_lab`·`shot_play`·`shot_reward`·`shot_shop`)과 카드뉴스 2장(`math4_carousel_04`·`_07`). 익명 체험 모드라 실명은 없다.
