#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
뉴랑 작업실 — 정적 블로그 빌더
------------------------------------------------------------
posts/<slug>.md  +  posts/<slug>/*  (원고·원본 이미지)
        ↓  python3 build.py
index.html · article/<slug>/index.html
assets/img/<slug>/*.webp (WebP 최적화) · assets/og/* (OG 이미지)
sitemap.xml · robots.txt · rss.xml

원고 문법 (posts/<slug>.md)
  --- (머리말: title, slug, category, date, description, dek, hero, hero_alt,
       hero_caption, hero_credit, hero_position, tags, cta_title, cta_desc,
       cta_label, cta_url, cta_note, related, fineprint) ---
  dek = 글 시작 부분 '한 줄 요약'(목록 카드와 글 상단 요약 문장으로 쓰인다)
  ## 섹션 제목
  ![대체텍스트](파일명 "캡션 :: 출처·라이선스 :: 원문링크")
    붙여 쓴 사진 줄(빈 줄이나 문장 없이 이어 붙인 사진)은 자동으로 가로 갤러리가 된다.
    PC는 2열 그리드, 모바일(≤640px)은 세로·정사각 두 장이면 2열, 세 장 이상이면 가로 스와이프.
    비율 1.5 이상 넓은 도판만 이어진 줄은 한 장씩 본문 폭 그대로. 사진을 누르면 크게 보기(라이트박스).
  일반 문단은 빈 줄로 구분 · - 목록 · > 인용(첫 줄 = 본문, 다음 줄 = 설명)
  :::copy title="박스 제목" button="버튼 이름"  …복사할 텍스트…  :::
"""
import html
import json
import re
import shutil
import sys
import xml.sax.saxutils as saxutils
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote, unquote

ROOT = Path(__file__).resolve().parent
POSTS_DIR = ROOT / "posts"
IMG_OUT = ROOT / "assets" / "img"
OG_OUT = ROOT / "assets" / "og"
ART_OUT = ROOT / "article"

KST = timezone(timedelta(hours=9))
SITE = json.loads((ROOT / "site.json").read_text("utf-8"))
SITE_URL = SITE["url"].rstrip("/") + "/"
SITE_NAME = SITE["name"]
SITE_SUB = SITE["subtitle"]
SITE_DESC = SITE["description"]
MAXW = int(SITE.get("max_image_width", 1280))
QUALITY = int(SITE.get("webp_quality", 80))
GA4_ID = str(SITE.get("ga4_id") or "").strip()

# 브랜드(파란 배경 뉴랑 로고) 파비콘·OG — 루트 favicon.ico + assets/brand/
BRAND_DIR = ROOT / "assets" / "brand"
FAVICON_LINKS = (
    '<link rel="icon" href="/note/favicon.ico" sizes="any">\n'
    '<link rel="icon" type="image/png" sizes="48x48" href="/note/assets/brand/favicon-48x48.png">\n'
    '<link rel="icon" type="image/png" sizes="32x32" href="/note/assets/brand/favicon-32x32.png">\n'
    '<link rel="icon" type="image/png" sizes="192x192" href="/note/assets/brand/favicon-192x192.png">\n'
    '<link rel="apple-touch-icon" sizes="180x180" href="/note/assets/brand/apple-touch-icon.png">'
)
DEFAULT_OG = f"{SITE_URL}assets/brand/og-default.png"
PUBLISHER_LOGO = f"{SITE_URL}assets/brand/publisher-logo.png"


def publisher_ld():
    """JSON-LD Organization — publisher.logo 에 파란 뉴랑 로고(512×512)를 넣는다."""
    return {
        "@type": "Organization",
        "name": SITE["publisher"],
        "url": SITE_URL,
        "logo": {"@type": "ImageObject", "url": PUBLISHER_LOGO, "width": 512, "height": 512},
    }


def esc(s):
    return html.escape(str(s), quote=True)


# ---------------------------------------------------------------- front matter
FM_RE = re.compile(r"^---[ \t]*\n(.*?)\n---[ \t]*(?:\n|$)", re.S)


def _load_front_matter(raw):
    """머리말 YAML을 읽는다. PyYAML이 있으면 Pages CMS가 저장한 따옴표·여러 줄·목록까지 그대로 해석한다."""
    try:
        import yaml
    except ImportError:
        yaml = None
    if yaml is not None:
        try:
            data = yaml.safe_load(raw) or {}
        except Exception as e:  # noqa: BLE001
            raise SystemExit(f"[오류] 머리말 YAML 문법 오류: {e}")
        if not isinstance(data, dict):
            raise SystemExit("[오류] 머리말은 key: value 형식이어야 합니다")
        return data
    # PyYAML이 없을 때의 예전 방식(한 줄 key: value 전용)
    meta = {}
    for line in raw.split("\n"):
        if not line.strip() or line.lstrip().startswith("#") or line.startswith((" ", "\t")):
            continue
        k, sep, v = line.partition(":")
        if not sep:
            continue
        k, v = k.strip(), v.strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
            v = v[1:-1]
        meta[k] = v
    return meta


def _plain(v, default=""):
    if v is None:
        return default
    if isinstance(v, bool):
        return "true" if v else "false"
    return str(v)


def _parse_dt(value):
    """2026-12-29 09:00 · 2026-12-29T09:00 · ISO(오프셋/Z) · YAML 날짜 객체를 모두 KST로."""
    if isinstance(value, datetime):
        return value.replace(tzinfo=KST) if value.tzinfo is None else value.astimezone(KST)
    if isinstance(value, date):
        return datetime(value.year, value.month, value.day, tzinfo=KST)
    s = str(value or "").strip()
    if s.endswith("Z") or s.endswith("z"):
        s = s[:-1] + "+00:00"
    for fmt in ("%Y-%m-%d %H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(s, fmt).replace(tzinfo=KST)
        except ValueError:
            pass
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        raise SystemExit(f"[오류] date 형식을 읽지 못했습니다: {value!r}")
    return dt.replace(tzinfo=KST) if dt.tzinfo is None else dt.astimezone(KST)


def parse_front_matter(text, name="<글>"):
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    if text.startswith("\ufeff"):
        text = text[1:]
    m = FM_RE.match(text)
    if not m:
        raise SystemExit(f"[오류] front matter 가 없습니다: {name}")
    data = _load_front_matter(m.group(1))
    body = text[m.end():].lstrip("\n")
    if not data.get("date"):
        raise SystemExit(f"[오류] date 가 없습니다: {name}")
    dt = _parse_dt(data.pop("date"))
    raw_tags = data.pop("tags", [])
    if isinstance(raw_tags, (list, tuple)):
        tags = []
        for item in raw_tags:
            tags += [t.strip() for t in _plain(item).split(",") if t.strip()]
    else:
        tags = [t.strip() for t in _plain(raw_tags).split(",") if t.strip()]
    meta = {str(k).strip(): _plain(v) for k, v in data.items() if v is not None}
    raw_related = data.get("related", [])
    if isinstance(raw_related, (list, tuple)):
        related = []
        for item in raw_related:
            related += [t.strip() for t in _plain(item).split(",") if t.strip()]
    else:
        related = [t.strip() for t in _plain(raw_related).replace("\n", ",").split(",") if t.strip()]
    meta["related"] = related
    meta["tags"] = tags
    meta["dt"] = dt
    meta["date"] = dt.strftime("%Y-%m-%d %H:%M")
    meta["slug"] = (meta.get("slug") or "").strip()
    return meta, body


def load_posts():
    posts = []
    for p in sorted(POSTS_DIR.glob("*.md")):
        meta, body = parse_front_matter(p.read_text("utf-8"), p.name)
        if not meta.get("slug"):
            meta["slug"] = p.stem
        if not meta.get("title"):
            raise SystemExit(f"[오류] title 이 없습니다: {p.name}")
        if not meta.get("hero"):
            raise SystemExit(f"[오류] hero(대표 사진) 가 없습니다: {p.name}")
        for k in ("category", "description", "dek", "hero_alt", "hero_caption", "hero_credit",
                  "hero_position", "cta_title", "cta_desc", "cta_label", "cta_url", "cta_note", "fineprint"):
            meta.setdefault(k, "")
        meta["file"] = p
        meta["body"] = body
        posts.append(meta)
    posts.sort(key=lambda m: m["dt"], reverse=True)
    return posts


# ---------------------------------------------------------------- images
_img_cache = {}
_used = {}


def src_stem(src_name):
    return Path(unquote(str(src_name)).replace("\\", "/").split("?")[0].split("#")[0]).stem


def resolve_image(slug, src_name):
    """이미지 경로 해석 — 기존 posts/<slug>/파일명 과 Pages CMS 업로드(/posts/uploads/파일명) 둘 다."""
    raw = unquote(str(src_name).strip()).replace("\\", "/")
    raw = raw.split("?")[0].split("#")[0]
    if raw.startswith("http://") or raw.startswith("https://"):
        raise SystemExit(f"[오류] 외부 이미지 주소는 게시 이미지로 쓸 수 없습니다: {raw}")
    if raw.startswith("/"):
        raw = raw.lstrip("/")
        if raw.startswith("note/"):
            raw = raw[len("note/"):]
    parts = [x for x in raw.split("/") if x not in ("", ".")]
    if not parts or ".." in parts:
        raise SystemExit(f"[오류] 이미지 경로가 올바르지 않습니다: {src_name!r} (글 {slug})")
    root_res = ROOT.resolve()
    candidates = [
        POSTS_DIR.joinpath(*parts),          # posts/uploads/파일 · posts/<slug>/파일
        ROOT.joinpath(*parts),               # posts/uploads/파일
        POSTS_DIR / slug / parts[-1],        # posts/<slug>/파일
        POSTS_DIR / "uploads" / parts[-1],   # 파일명만 적은 업로드
    ]
    for c in candidates:
        try:
            r = c.resolve()
        except OSError:
            continue
        if r.is_file() and (r == root_res or root_res in r.parents):
            return r
    tried = ", ".join(str(c.relative_to(ROOT)) for c in candidates)
    raise SystemExit(f"[오류] 이미지 없음: {src_name!r} (글 {slug}) — 찾은 곳: {tried}")


def optimize_image(slug, src_name):
    key = (slug, src_name)
    if key in _img_cache:
        _used.setdefault(slug, set()).add(_img_cache[key][0])
        return _img_cache[key]
    src = resolve_image(slug, src_name)
    out = IMG_OUT / slug / (src.stem + ".webp")
    out.parent.mkdir(parents=True, exist_ok=True)
    from PIL import Image
    with Image.open(src) as im:
        w, h = im.size
        if w > MAXW:
            nh = round(h * MAXW / w)
            im = im.resize((MAXW, nh), Image.LANCZOS)
            w, h = MAXW, nh
        if im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGBA")
        else:
            im = im.convert("RGB")
        im.save(out, "WEBP", quality=QUALITY, method=6)
    info = (out.name, w, h, out.stat().st_size)
    _img_cache[key] = info
    _used.setdefault(slug, set()).add(out.name)
    return info


def img_url(slug, name):
    return f"{SITE_URL}assets/img/{slug}/{name}"


# ---------------------------------------------------------------- markdown-ish renderer
FIG_RE = re.compile(r'^!\[(?P<alt>.*)\]\((?P<src>.+?)\s+"(?P<title>.*)"\)\s*$')
FIG_PLAIN_RE = re.compile(r"^!\[(?P<alt>.*)\]\((?P<src>\S+)\)\s*$")


def fig_parts(slug, alt, src, title, prefix="../../"):
    """사진 한 장 → (figure HTML, 가로 px, 세로 px). 사진을 누르면 크게 보기(라이트박스)가 열린다."""
    parts = [x.strip() for x in title.split(" :: ")] if title else []
    cap = parts[0] if parts and parts[0] else alt
    credit = parts[1] if len(parts) > 1 else ""
    link = parts[2] if len(parts) > 2 else ""
    name, w, h, _ = optimize_image(slug, src)
    # 세로 사진도 440px로 줄이지 않고 본문 폭을 그대로 쓴다. 작은 원본만 원래 폭을 넘기지 않게 제한.
    style = f' style="max-width:{w}px"' if w < 720 else ""
    tag = '<span class="fig-tag">AI 연출</span>' if credit.startswith("AI 연출") else ""
    credit_html = f'<span class="src"> · {esc(credit)}</span>' if credit else ""
    link_html = (
        f' <a class="src-link" href="{esc(link)}" target="_blank" rel="noopener nofollow">원문 ↗</a>'
        if link else ""
    )
    url = f"{prefix}assets/img/{slug}/{name}"
    html_fig = (
        f'<figure class="fig"{style}>'
        f'<a class="fig-zoom" href="{url}" aria-label="{esc(alt)} — 사진 크게 보기">'
        f'<img src="{url}" alt="{esc(alt)}" width="{w}" height="{h}" '
        f'loading="lazy" decoding="async"></a>'
        f"<figcaption>{tag}<span class=\"cap-t\">{esc(cap)}</span>{credit_html}{link_html}</figcaption>"
        f"</figure>"
    )
    return html_fig, w, h


# 연속으로 붙여 쓴 사진 줄은 가로 갤러리로 묶는다 (새 글도 자동 적용, 원고에 표시 불필요).
#  · 두 장(비율이 비슷하고 세로·정사각이면): PC 2열 · 모바일 2열 나란히
#  · 세 장 이상(또는 비율이 크게 다른 두 장): PC 2열 · 모바일 가로 스와이프(스크롤 스냅)
#  · 가로로 넓은 도판(비율 1.5 이상)만 이어진 줄은 한 장씩 본문 폭 그대로 둔다
WIDE_RATIO = 1.5
PAIR_MAX_SPREAD = 1.3
PAIR_MAX_RATIO = 1.1


def gallery_html(items):
    n = len(items)
    ratios = [x["w"] / x["h"] for x in items]
    pair = (
        n == 2
        and max(ratios) / min(ratios) <= PAIR_MAX_SPREAD
        and min(ratios) < PAIR_MAX_RATIO
    )
    cls = "gallery gallery--pair" if pair else "gallery gallery--swipe"
    figs = "".join(x["html"] for x in items)
    bar = ""
    if not pair:
        dots = "".join(
            f'<button type="button" class="gallery-dot{" is-on" if k == 0 else ""}" data-goto="{k}" '
            f'aria-label="{k + 1}번째 사진 보기"></button>'
            for k in range(n)
        )
        bar = (
            f'<div class="gallery-bar"><div class="gallery-dots">{dots}</div>'
            f'<span class="gallery-count" aria-hidden="true">1 / {n}</span></div>'
        )
    hint = "두 장을 나란히" if pair else "좌우로 넘겨 보세요"
    return (
        f'<div class="{cls}" data-gallery data-count="{n}">'
        f'<div class="gallery-track" role="group" aria-label="사진 {n}장 — {hint}" tabindex="0">{figs}</div>'
        f"{bar}</div>"
    )


MD_LINK_RE = re.compile(r'\[([^\]]+)\]\((https?://[^\s)]+)\)')


def inline_html(text):
    """본문 인라인 링크 [문구](https://...)만 <a>로 바꾸고 나머지는 HTML 이스케이프."""
    parts, pos = [], 0
    for m in MD_LINK_RE.finditer(text):
        parts.append(esc(text[pos:m.start()]))
        parts.append(
            f'<a href="{esc(m.group(2))}" target="_blank" rel="noopener noreferrer">{esc(m.group(1))}</a>'
        )
        pos = m.end()
    parts.append(esc(text[pos:]))
    return "".join(parts)


def render_body(slug, body):
    """본문 → (섹션 HTML, 사진 수, 읽기 분량 문자수, 섹션 목차 정보)"""
    lines = body.split("\n")
    out = []
    sections = []
    extra_text_len = 0
    fig_count = 0
    para, para_chars = [], 0
    open_section = False
    prompt_idx = 0
    i, n = 0, len(lines)

    def flush_para():
        nonlocal para, para_chars
        if para:
            text = " ".join(x.strip() for x in para)
            out.append(f"<p>{inline_html(text)}</p>")
            para = []
        para_chars = 0

    fig_buf = []

    def flush_figs():
        """이어 붙은 사진 줄을 내보낸다 — 두 장 이상이면 가로 갤러리, 아니면 한 장씩."""
        nonlocal fig_buf
        if not fig_buf:
            return
        wide_only = all(x["w"] / x["h"] >= WIDE_RATIO for x in fig_buf)
        if len(fig_buf) >= 2 and not wide_only:
            out.append(gallery_html(fig_buf))
        else:
            out.extend(x["html"] for x in fig_buf)
        fig_buf = []

    while i < n:
        line = lines[i]
        stripped = line.strip()

        if not stripped:
            flush_para()
            i += 1
            continue

        if stripped.startswith(":::copy"):
            flush_para()
            flush_figs()
            attrs = dict(re.findall(r'(\w+)="(.*?)"', stripped))
            title = attrs.get("title", "복사용 텍스트")
            button = attrs.get("button", "복사")
            prompt_idx += 1
            pid = f"prompt-{prompt_idx}"
            block = []
            i += 1
            while i < n and lines[i].strip() != ":::":
                block.append(lines[i])
                i += 1
            i += 1
            content = "\n".join(block).strip("\n")
            content = re.sub(r"\n{3,}", "\n\n", content)
            extra_text_len += len(re.sub(r"\s", "", content))
            out.append(
                f'<div class="prompt"><div class="prompt-hd">'
                f'<span class="prompt-title">{esc(title)}</span>'
                f'<button class="copy-btn" type="button" data-copy="#{pid}" '
                f'aria-label="{esc(button)}">{esc(button)}</button></div>'
                f'<pre id="{pid}" tabindex="0">{esc(content)}</pre></div>'
            )
            continue

        if stripped.startswith("## "):
            flush_para()
            flush_figs()
            if open_section:
                out.append("</section>")
            # 번호·라벨(eyebrow) 없이 깔끔한 소제목(h2)만 둔다
            sec_title = stripped[3:].strip()
            sec_id = f"sec-{len(sections) + 1}"
            sections.append({"id": sec_id, "title": sec_title, "level": 2})
            out.append(f'<section class="post-sec" id="{esc(sec_id)}"><h2>{esc(sec_title)}</h2>')
            extra_text_len += len(re.sub(r"\s", "", sec_title))
            open_section = True
            i += 1
            continue

        m = FIG_RE.match(stripped)
        if m:
            flush_para()
            html_fig, w, h = fig_parts(slug, m.group("alt"), m.group("src"), m.group("title"))
            fig_buf.append({"html": html_fig, "w": w, "h": h})
            fig_count += 1
            i += 1
            continue
        m = FIG_PLAIN_RE.match(stripped)
        if m:
            flush_para()
            html_fig, w, h = fig_parts(slug, m.group("alt"), m.group("src"), "")
            fig_buf.append({"html": html_fig, "w": w, "h": h})
            fig_count += 1
            i += 1
            continue

        if stripped.startswith(">"):
            flush_para()
            flush_figs()
            q = []
            while i < n and lines[i].strip().startswith(">"):
                q.append(lines[i].strip()[1:].strip())
                i += 1
            q = [x for x in q if x]
            main_q = q[0] if q else ""
            sub_q = " ".join(q[1:]) if len(q) > 1 else ""
            extra_text_len += len(re.sub(r"\s", "", "".join(q)))
            out.append(
                '<blockquote class="quote">'
                + (f'<p class="q-main">{esc(main_q)}</p>' if main_q else "")
                + (f'<p class="q-sub">{esc(sub_q)}</p>' if sub_q else "")
                + "</blockquote>"
            )
            continue

        if stripped.startswith("- "):
            flush_para()
            flush_figs()
            items = []
            while i < n and lines[i].strip().startswith("- "):
                txt = lines[i].strip()[2:].strip()
                items.append(txt)
                extra_text_len += len(re.sub(r"\s", "", txt))
                i += 1
            out.append("<ul>" + "".join(f"<li>{inline_html(t)}</li>" for t in items) + "</ul>")
            continue

        if not para and stripped.startswith("### "):
            flush_figs()
            sub_title = stripped[4:].strip()
            sub_id = f"sec-{len(sections) + 1}"
            sections.append({"id": sub_id, "title": sub_title, "level": 3})
            out.append(f'<h3 id="{esc(sub_id)}">{esc(sub_title)}</h3>')
            extra_text_len += len(re.sub(r"\s", "", sub_title))
            i += 1
            continue

        if not para:
            flush_figs()
        para.append(stripped)
        extra_text_len += len(re.sub(r"\s", "", stripped))
        i += 1

    flush_para()
    flush_figs()
    if open_section:
        out.append("</section>")
    return "\n".join(out), fig_count, extra_text_len, sections


def summary_html(p):
    """글 시작 부분 '한 줄 요약' — frontmatter dek(없으면 description). 예전 목차 자리에 놓는다."""
    text = (p.get("dek") or p.get("description") or "").strip()
    if not text:
        return ""
    return (
        '<aside class="art-summary" aria-label="한 줄 요약">'
        '<span class="art-summary-label">한 줄 요약</span>'
        f'<p>{esc(text)}</p></aside>'
    )


# ---------------------------------------------------------------- page shell
def head_html(title, desc, canonical, og_type, og_title, og_image, og_w, og_h, og_alt, css_href, jsonld=None, extra_head=""):
    ld = ""
    if jsonld is not None:
        raw = json.dumps(jsonld, ensure_ascii=False, separators=(",", ":"))
        raw = raw.replace("</", "<\\/")
        ld = f'\n<script type="application/ld+json">{raw}</script>'
    verify = SITE.get("verification") or {}
    verify_meta = ""
    if verify.get("google"):
        verify_meta += f'\n<meta name="google-site-verification" content="{esc(verify["google"])}">'
    if verify.get("naver"):
        verify_meta += f'\n<meta name="naver-site-verification" content="{esc(verify["naver"])}">'
    ga = ""
    if GA4_ID:
        ga = (
            f'\n<script async src="https://www.googletagmanager.com/gtag/js?id={esc(GA4_ID)}"></script>'
            "\n<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}"
            f"gtag('js',new Date());gtag('config','{esc(GA4_ID)}');</script>"
        )
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{esc(canonical)}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta name="author" content="{esc(SITE['author'])}">{verify_meta}
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#FFFFFF">
<meta property="og:site_name" content="{esc(SITE_NAME)}">
<meta property="og:locale" content="ko_KR">
<meta property="og:type" content="{og_type}">
<meta property="og:title" content="{esc(og_title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{esc(canonical)}">
<meta property="og:image" content="{esc(og_image)}">
<meta property="og:image:width" content="{og_w}">
<meta property="og:image:height" content="{og_h}">
<meta property="og:image:alt" content="{esc(og_alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(og_title)}">
<meta name="twitter:description" content="{esc(desc)}">
<meta name="twitter:image" content="{esc(og_image)}">
<link rel="alternate" type="application/rss+xml" title="{esc(SITE_NAME)} RSS" href="{esc(SITE_URL)}rss.xml">
{FAVICON_LINKS}
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="{css_href}">{extra_head}{ga}{ld}
</head>"""


def _href_with_prefix(url, prefix):
    """site.json의 상대 주소(./ 등)를 현재 페이지 깊이에 맞춘다. 외부 주소는 그대로."""
    if url.startswith(("http://", "https://", "mailto:", "tel:", "#", "//")):
        return url
    if not prefix:
        return url
    if url.startswith("./"):
        return prefix + url[2:]
    if url.startswith("/"):
        return prefix + url.lstrip("/")
    return prefix + url


def nav_html(prefix=""):
    """상단 우측 1줄 메뉴 — site.json nav_links를 그대로 그린다.
    로컬 주소(?cat=카테고리 포함)에는 data-cat을 붙여 홈에서 JS 필터·활성표시에 쓴다."""
    links = []
    for l in (SITE.get("nav_links") or []):
        if isinstance(l, dict):
            label = str(l.get("label") or "").strip()
            url = str(l.get("url") or "").strip()
            ext_flag = bool(l.get("external"))
        else:
            label, url, ext_flag = str(l).strip(), "", False
        if not label or not url:
            continue
        is_ext = ext_flag or _is_external(url)
        href = url if is_ext else _href_with_prefix(url, prefix)
        target = ' target="_blank" rel="noopener"' if url.startswith(("http://", "https://")) else ""
        attrs = ""
        if not is_ext:
            cat = ""
            if "?" in url:
                for part in url.split("?", 1)[1].split("&"):
                    k, _, v = part.partition("=")
                    if k == "cat":
                        cat = unquote(v)
            attrs = f' data-cat="{esc(cat)}"'
        links.append(f'<a class="nav-link"{attrs} href="{esc(href)}"{target}>{esc(label)}</a>')
    if not links:
        return ""
    return '<nav class="site-nav" aria-label="주요 메뉴"><div class="site-nav-in">' + "".join(links) + "</div></nav>"


def search_dock_html():
    """헤더 검색창(홈 전용) — 넓은 화면은 헤더 오른쪽에 슬림하게, 좁은 화면(≤980px)은 돋보기 버튼으로 펼친다."""
    return """<div class="search-dock" data-search-dock>
      <div class="search-box" role="search">
        <svg class="search-ico" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.6-3.6"></path></svg>
        <input class="search-input" type="search" id="home-search" name="q" placeholder="제목·태그로 검색" aria-label="글 검색" autocomplete="off" enterkeyhint="search">
        <button class="search-clear" type="button" data-search-clear aria-label="검색어 지우기" hidden>✕</button>
      </div>
      <button class="search-close" type="button" data-search-close aria-label="검색창 닫기">닫기</button>
    </div>"""


def search_toggle_html():
    """좁은 화면에서만 보이는 헤더 돋보기 버튼 — 누르면 헤더 아래에 검색줄이 펼쳐진다."""
    return """<button type="button" class="search-toggle" data-search-toggle aria-label="글 검색 열기" aria-expanded="false" aria-controls="home-search"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.6-3.6"></path></svg></button>"""


def header_html(prefix="", with_search=False):
    brand_href = prefix if prefix else "./"
    dock = ("\n      " + search_dock_html()) if with_search else ""
    toggle = ("\n    " + search_toggle_html()) if with_search else ""
    return f"""<header class="masthead">
  <div class="wrap mast-in">
    <a class="brand" href="{esc(brand_href)}" aria-label="{esc(SITE_NAME)} 홈"><span class="brand-name">{esc(SITE_NAME)}</span><span class="brand-sub">{esc(SITE_SUB)}</span></a>
    <div class="mast-right">{nav_html(prefix)}{dock}</div>{toggle}
  </div>
</header>"""


def home_header_html():
    return header_html("", with_search=True)


def article_header_html():
    return header_html("../../")



def _is_external(href):
    return href.startswith(("http://", "https://", "mailto:", "tel:", "#"))


def footer_html(prefix=""):
    links = []
    for l in SITE.get("footer_links", []):
        href = str(l["href"])
        ext = _is_external(href)
        target = ' target="_blank" rel="noopener"' if href.startswith(("http://", "https://")) else ""
        links.append(f'<a href="{esc(href if ext else prefix + href)}"{target}>{esc(l["label"])}</a>')
    links = "".join(links)
    year = datetime.now(KST).year
    return f"""<footer class="site-foot">
  <div class="wrap foot-in">
    <span>© <span class="foot-brand">{esc(SITE_NAME)}</span> {year}</span>
    <span class="foot-links">{links}</span>
  </div>
</footer>
<div class="toast" role="status" aria-live="polite"></div>"""


_posts_cache = None


def _present_cats():
    return {p["category"] for p in _posts_cache}


def date_dot(dt):
    return f"{dt.year}. {dt.month:02d}. {dt.day:02d}"


def read_minutes(p):
    return p.get("_read_min", 1)


# ---------------------------------------------------------------- home
HOME_FIRST = 12  # 홈 처음에 보여 주는 글 수 (대표 글 1 + 목록 11)


def _tag_attr(p):
    """data-tags — 소문자 태그를 |태그|태그| 형태로 (부분 일치 방지)."""
    return "|" + "|".join(t.strip().lower() for t in p.get("tags", []) if t.strip()) + "|"


def _search_blob(p):
    """홈 실시간 검색용 문자열 — 제목·요약·설명·카테고리·태그."""
    parts = [p["title"], p.get("dek") or "", p.get("description") or "", p["category"]] + list(p.get("tags", []))
    return " ".join(parts).lower()


def card_tags_html(p, prefix="./"):
    """카드 태그 칩 — 누르면 /note/?tag=태그 로 모아보기. 태그가 없는 글은 생략."""
    tags = [t for t in p.get("tags", []) if t.strip()]
    if not tags:
        return ""
    chips = "".join(f'<a class="tag" href="{prefix}?tag={quote(t)}">#{esc(t)}</a>' for t in tags)
    return f'<div class="card-tags">{chips}</div>'


def home_tools_html():
    """본문 상단 안내 줄 — 태그 모아보기 배너와 검색 결과 안내(둘 다 필요할 때만 JS가 보여 준다. 검색창은 헤더로 이동)."""
    return """  <div class="home-tools" data-home-tools hidden>
    <div class="tag-banner" data-tag-banner hidden>
      <span class="tag-banner-label">#<b data-tag-name></b> <span data-tag-count></span></span>
      <a class="tag-banner-all" href="./">전체 보기 ×</a>
    </div>
    <p class="search-status" data-search-status role="status" aria-live="polite" hidden></p>
  </div>"""


def build_home(posts):
    lead, rest = posts[0], posts[1:]
    hero_name, hw, hh, _ = optimize_image(lead["slug"], lead["hero"])
    pos = lead.get("hero_position") or "50% 50%"
    lead_cls = "lead-media is-contain" if hh > hw * 1.4 else "lead-media"
    lead_html = f"""  <article class="lead" data-post-cat="{esc(lead['category'])}" data-tags="{esc(_tag_attr(lead))}" data-search="{esc(_search_blob(lead))}">
    <a class="lead-link" href="article/{lead['slug']}/">
      <div class="{lead_cls}"><img class="lead-img" src="assets/img/{lead['slug']}/{hero_name}" alt="{esc(lead.get('hero_alt') or lead['title'])}" width="{hw}" height="{hh}" loading="eager" fetchpriority="high" decoding="async" style="object-position:{esc(pos)}"></div>
      <span class="lead-kicker">{esc(lead['category'])}</span>
      <h2 class="lead-title">{esc(lead['title'])}</h2>
      <p class="lead-dek">{esc(lead.get('dek') or lead.get('description', ''))}</p>
      <p class="meta"><span>{date_dot(lead['dt'])}</span><span>읽는 데 약 {read_minutes(lead)}분</span></p>
    </a>
    {card_tags_html(lead)}
  </article>"""

    first_rest = HOME_FIRST - 1  # 대표 글 1편을 빼고 처음에 보여 줄 목록 글 수
    items = []
    for k, p in enumerate(rest):
        name, w, h, _ = optimize_image(p["slug"], p["hero"])
        item_cls = "item-media is-contain" if h > w * 1.4 else "item-media"
        hide = " hidden" if k >= first_rest else ""
        items.append(f"""    <article class="post-item" data-post-cat="{esc(p['category'])}" data-tags="{esc(_tag_attr(p))}" data-search="{esc(_search_blob(p))}"{hide}>
      <a class="item-link" href="article/{p['slug']}/">
        <div class="{item_cls}"><img class="item-thumb" src="assets/img/{p['slug']}/{name}" alt="{esc(p.get('hero_alt') or p['title'])}" width="{w}" height="{h}" loading="lazy" decoding="async" style="object-position:{esc(p.get('hero_position') or '50% 50%')}"></div>
        <div class="item-body">
          <span class="item-kicker">{esc(p['category'])}</span>
          <h3 class="item-title">{esc(p['title'])}</h3>
          <p class="item-dek">{esc(p.get('dek') or p.get('description', ''))}</p>
          <p class="meta"><span>{date_dot(p['dt'])}</span><span>읽는 데 약 {read_minutes(p)}분</span></p>
        </div>
      </a>
      {card_tags_html(p)}
    </article>""")
    list_html = ""
    if items:
        list_html = '  <section class="post-list" aria-label="최신 글">\n' + "\n".join(items) + "\n  </section>"
    remaining = max(0, len(rest) - first_rest)
    more_hidden = "" if remaining else " hidden"
    more_html = (
        f'  <div class="more-wrap"><button type="button" class="more-btn" data-more-btn{more_hidden}>'
        f"더 보기 (남은 {remaining}편)</button></div>"
    )

    canonical = SITE_URL
    og_image = DEFAULT_OG
    jsonld = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "WebSite",
                "@id": f"{SITE_URL}#website",
                "name": SITE_NAME,
                "alternateName": "note",
                "url": SITE_URL,
                "description": SITE_DESC,
                "inLanguage": "ko",
                "publisher": publisher_ld(),
            },
            {
                "@type": "Blog",
                "@id": f"{SITE_URL}#blog",
                "name": SITE_NAME,
                "subtitle": SITE_SUB,
                "url": SITE_URL,
                "description": SITE_DESC,
                "inLanguage": "ko",
                "isPartOf": {"@id": f"{SITE_URL}#website"},
                "publisher": publisher_ld(),
                "blogPost": [
                    {
                        "@type": "BlogPosting",
                        "headline": p["title"],
                        "description": p.get("description", ""),
                        "url": f"{SITE_URL}article/{p['slug']}/",
                        "datePublished": p["dt"].isoformat(),
                        "image": img_url(p["slug"], optimize_image(p["slug"], p["hero"])[0]),
                    }
                    for p in posts
                ],
            },
        ],
    }
    title = f"{SITE_NAME} — {SITE_SUB}"
    head = head_html(
        title, SITE_DESC, canonical, "website", title, og_image, 1200, 630,
        f"{SITE_NAME} — {SITE_SUB}", "assets/style.css", jsonld,
    )
    return f"""{head}
<body>
{home_header_html()}
<main class="wrap home-main">
{home_tools_html()}
{lead_html}
{list_html}
{more_html}
  <p class="empty-note">이 카테고리의 글은 아직 없습니다.</p>
</main>
{footer_html('')}
<script src="assets/app.js"></script>
</body>
</html>
"""


# ---------------------------------------------------------------- article
def _cta_box(p):
    """글 하단 박스형 단일 CTA — 제목·한 줄 설명·버튼 하나."""
    if not p.get("cta_url"):
        return ""
    label = (p.get("cta_label") or "바로 보기").strip()
    title = (p.get("cta_title") or "").strip()
    if not title:
        # cta_title 이 없으면 버튼 문구에서 화살표를 떼고 제목으로 쓴다
        title = re.sub(r"[\s→↗>–-]+$", "", label).strip() or label
    desc = (p.get("cta_desc") or p.get("cta_note") or "").strip()
    note = p.get("cta_note", "").strip() if p.get("cta_desc", "").strip() else ""
    return f"""<aside class="single-cta" aria-label="바로 가기">
  <div class="cta-copy">
    <h3 class="cta-title">{esc(title)}</h3>
    {f'<p class="cta-desc">{esc(desc)}</p>' if desc else ''}
  </div>
  <a class="cta-btn" href="{esc(p['cta_url'])}" target="_blank" rel="noopener">{esc(label)}</a>
</aside>{f'<p class="cta-note">{esc(note)}</p>' if note else ''}"""


def related_html(p):
    """함께 볼 수 있는 노트 — related frontmatter 우선, 없으면 다른 최신 글 최대 2편. 썸네일 포함."""
    posts = _posts_cache or []
    others = [x for x in posts if x["slug"] != p["slug"]]
    picked = []
    for slug in p.get("related", []):
        for x in others:
            if x["slug"] == slug and x not in picked:
                picked.append(x)
    for x in others:
        if len(picked) >= 2:
            break
        if x not in picked:
            picked.append(x)
    picked = picked[:2]
    if not picked:
        return ""
    cards = []
    for x in picked:
        summary = (x.get("dek") or x.get("description") or "").strip()
        thumb = ""
        if x.get("hero"):
            name, w, h, _ = optimize_image(x["slug"], x["hero"])
            cls = "related-media is-contain" if h > w * 1.4 else "related-media"
            pos = x.get("hero_position") or "50% 50%"
            thumb = (
                f'<span class="{cls}"><img src="../../assets/img/{esc(x["slug"])}/{esc(name)}" '
                f'alt="{esc(x.get("hero_alt") or x["title"])}" width="{w}" height="{h}" '
                f'loading="lazy" decoding="async" style="object-position:{esc(pos)}"></span>'
            )
        cards.append(
            f'<li><a class="related-card" href="../{esc(x["slug"])}/">'
            f'{thumb}<span class="related-body">'
            f'<span class="related-kicker">{esc(x["category"])}</span>'
            f'<span class="related-title">{esc(x["title"])}</span>'
            + (f'<span class="related-desc">{esc(summary)}</span>' if summary else "")
            + f'<span class="related-date">{date_dot(x["dt"])}</span></span></a></li>'
        )
    return (
        '<section class="related" aria-labelledby="related-title">'
        '<h2 class="related-head" id="related-title">함께 볼 수 있는 노트</h2>'
        '<ul class="related-list">' + "".join(cards) + "</ul></section>"
    )


def react_html(slug):
    """글 하단 공감(♥)·조회수 — post-react.js 가 Supabase 통계를 읽어 오면 보인다.
    SQL 미적용이면 hidden 그대로 두어 깨진 UI 없이 조용히 숨는다."""
    return (
        f'<div class="post-react" data-post-react data-post-slug="{esc(slug)}" hidden>'
        '<button class="react-like" type="button" data-react-like aria-pressed="false" aria-label="이 글에 공감하기">'
        '<span>공감</span><span class="react-heart" aria-hidden="true">♥</span>'
        '<span class="react-like-count" data-react-like-count>0</span></button>'
        '<span class="react-views">조회 <b data-react-view-count>0</b></span>'
        '</div>'
    )


def comments_html(slug):
    """글 하단 자체 댓글 — 로그인 없이 닉네임·비밀번호. comments.js 가 RPC 로 목록·등록·삭제."""
    return f"""<section class="comments" id="comments" data-comments data-comment-slug="{esc(slug)}" aria-labelledby="comments-title">
  <div class="cmt-head">
    <h2 class="cmt-title" id="comments-title">댓글 <span class="cmt-count" data-cmt-count>0</span></h2>
    <p class="cmt-sub">로그인 없이 닉네임과 비밀번호만으로 남길 수 있어요.</p>
  </div>
  <div class="cmt-status" data-cmt-status role="status" hidden></div>
  <ol class="cmt-list" data-cmt-list aria-live="polite"></ol>
  <p class="cmt-empty" data-cmt-empty hidden>아직 댓글이 없어요. 첫 댓글을 남겨 보세요.</p>
  <form class="cmt-form" data-cmt-form novalidate>
    <div class="cmt-hp" aria-hidden="true">
      <label>웹사이트<input type="text" name="website" tabindex="-1" autocomplete="off"></label>
    </div>
    <label class="cmt-field cmt-field-body" for="cmt-body"><span class="cmt-sr">댓글 내용</span>
      <textarea id="cmt-body" name="body" rows="1" maxlength="500" placeholder="댓글 남기기... (2~500자)" required></textarea>
    </label>
    <div class="cmt-extra" data-cmt-extra>
      <div class="cmt-row">
        <label class="cmt-field" for="cmt-nickname"><span>닉네임</span>
          <input id="cmt-nickname" type="text" name="nickname" maxlength="20" autocomplete="nickname" placeholder="예) 디자인궁금" required>
        </label>
        <label class="cmt-field" for="cmt-password"><span>비밀번호 <em>4자 이상</em></span>
          <input id="cmt-password" type="password" name="password" maxlength="64" autocomplete="new-password" placeholder="삭제할 때 사용" required>
        </label>
      </div>
      <div class="cmt-actions">
        <span class="cmt-hint" data-cmt-hint>링크·홍보는 검토 후 공개</span>
        <span class="cmt-btns">
          <button class="cmt-cancel" type="button" data-cmt-cancel>취소</button>
          <button class="cmt-submit" type="submit" data-cmt-submit>등록</button>
        </span>
      </div>
    </div>
    <p class="cmt-msg" data-cmt-msg role="status" aria-live="polite" hidden></p>
  </form>
  <dialog class="cmt-dialog" data-cmt-dialog aria-labelledby="cmt-dialog-title">
    <form class="cmt-dialog-in" data-cmt-del-form novalidate>
      <h3 class="cmt-dialog-title" id="cmt-dialog-title">댓글 삭제</h3>
      <p class="cmt-dialog-desc">댓글을 등록할 때 정한 비밀번호를 입력해 주세요.</p>
      <label class="cmt-field" for="cmt-delpw"><span>비밀번호</span>
        <input id="cmt-delpw" type="password" name="delpw" maxlength="64" autocomplete="off" required>
      </label>
      <p class="cmt-msg" data-cmt-del-msg role="alert" hidden></p>
      <div class="cmt-dialog-actions">
        <button type="button" class="cmt-btn-ghost" data-cmt-del-cancel>취소</button>
        <button type="submit" class="cmt-btn-danger" data-cmt-del-ok>삭제</button>
      </div>
    </form>
  </dialog>
</section>"""


def share_html():
    """글 하단 링크 복사·공유하기 버튼 — app.js 가 클립보드/기기 공유를 처리한다."""
    return (
        '<div class="post-share" role="group" aria-label="이 글 공유">'
        '<button type="button" class="share-btn" data-share-copy>'
        '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1L11.6 4.3"></path><path d="M14 11a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.4-1.4"></path></svg>'
        '<span>링크 복사</span></button>'
        '<button type="button" class="share-btn" data-share-send>'
        '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3"></path><path d="M7 8l5-5 5 5"></path><path d="M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5"></path></svg>'
        '<span>공유하기</span></button>'
        '</div>'
    )


def toc_html(sections):
    """PC 넓은 화면(≥1220px) 우측 여백에 붙는 작은 목차 — h2·h3 제목이 2개 이상일 때만."""
    if len(sections) < 2:
        return ""
    items = "".join(
        f'<li class="toc-item toc-l{s.get("level", 2)}"><a href="#{esc(s["id"])}" data-toc-link>{esc(s["title"])}</a></li>'
        for s in sections
    )
    return (
        '<nav class="toc" aria-label="목차" data-toc>'
        '<p class="toc-title">목차</p>'
        f'<ol class="toc-list">{items}</ol></nav>'
    )


def post_nav_html(p):
    """날짜순 이전 글 / 다음 글 카드. (이전 글 = 먼저 올린 글, 다음 글 = 나중 글)"""
    posts = _posts_cache or []
    idx = next((i for i, x in enumerate(posts) if x["slug"] == p["slug"]), None)
    if idx is None or len(posts) < 2:
        return ""
    newer = posts[idx - 1] if idx > 0 else None
    older = posts[idx + 1] if idx + 1 < len(posts) else None

    def card(x, cls, arrow, label):
        return (
            f'<a class="post-nav-card {cls}" href="../{esc(x["slug"])}/">'
            f'<span class="post-nav-dir">{arrow} {label}</span>'
            f'<span class="post-nav-title">{esc(x["title"])}</span>'
            f'<span class="post-nav-date">{date_dot(x["dt"])}</span></a>'
        )

    left = card(older, "post-nav-prev", "←", "이전 글") if older else '<span class="post-nav-card is-empty" aria-hidden="true"></span>'
    right = card(newer, "post-nav-next", "다음 글", "→") if newer else '<span class="post-nav-card is-empty" aria-hidden="true"></span>'
    return f'<nav class="post-nav" aria-label="이전 글과 다음 글">{left}{right}</nav>'


def build_article(p):
    slug = p["slug"]
    hero_name, hw, hh, _ = optimize_image(slug, p["hero"])
    body_html, fig_count, chars, sections = render_body(slug, p["body"])
    photos = fig_count + 1
    minutes = max(1, round((chars + len(p.get("dek", ""))) / 600))
    p["_read_min"] = minutes
    pos = p.get("hero_position") or "50% 50%"
    hcap = p.get("hero_caption", "")
    hcredit = p.get("hero_credit", "")
    htag = '<span class="fig-tag">AI 연출</span>' if hcredit.startswith("AI 연출") else ""
    hcap_html = f'<span class="cap-t">{esc(hcap)}</span>' if hcap else ""
    hcredit_html = (
        f'<span class="src">{" · " if hcap else ""}{esc(hcredit)}</span>' if hcredit else ""
    )
    hero_style = f' style="max-width:{hw}px"' if hw < 700 else ""
    hero = f"""<figure class="hero"{hero_style}>
  <div class="hero-media"><img src="../../assets/img/{slug}/{hero_name}" alt="{esc(p.get('hero_alt') or p['title'])}" width="{hw}" height="{hh}" fetchpriority="high" decoding="async"></div>
  <figcaption>{htag}{hcap_html}{hcredit_html}</figcaption>
</figure>""" if (hcap or hcredit) else ""

    tags = "".join(f'<a class="tag" href="../../?tag={quote(t)}">#{esc(t)}</a>' for t in p.get("tags", []))
    fine = f'<p class="fineprint">{esc(p["fineprint"])}</p>' if p.get("fineprint") else ""
    cta = _cta_box(p)
    related = related_html(p)
    toc = toc_html(sections)
    share = share_html()
    prevnext = post_nav_html(p)

    canonical = f"{SITE_URL}article/{slug}/"
    og_image = f"{SITE_URL}assets/og/{slug}.jpg"
    title = f"{p['title']} — {SITE_NAME}"
    meta_line = (
        f"<span>{date_dot(p['dt'])}</span><span>{esc(SITE['author'])}</span>"
        f"<span>읽는 데 약 {minutes}분</span><span>사진 {photos}장</span>"
    )
    jsonld = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": ["BlogPosting", "Article"],
                "headline": p["title"],
                "description": p.get("description", ""),
                "image": [img_url(slug, hero_name), og_image],
                "datePublished": p["dt"].isoformat(),
                "dateModified": p["dt"].isoformat(),
                "author": {"@type": "Person", "name": SITE["author"], "url": SITE.get("author_url", SITE_URL)},
                "publisher": publisher_ld(),
                "mainEntityOfPage": {"@type": "WebPage", "@id": canonical},
                "articleSection": p["category"],
                "keywords": ", ".join(p.get("tags", [])),
                "inLanguage": "ko",
                "isAccessibleForFree": True,
                "isPartOf": {"@type": "Blog", "name": SITE_NAME, "url": SITE_URL},
            },
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": SITE_NAME, "item": SITE_URL},
                    {"@type": "ListItem", "position": 2, "name": p["category"], "item": f"{SITE_URL}?cat=" + quote(p["category"])},
                    {"@type": "ListItem", "position": 3, "name": p["title"], "item": canonical},
                ],
            },
        ],
    }
    head = head_html(
        title, p.get("description", ""), canonical, "article", p["title"], og_image, 1200, 630,
        p.get("hero_alt") or p["title"], "../../assets/style.css", jsonld,
        extra_head='\n<link rel="stylesheet" href="../../assets/comments.css">',
    )
    summary = summary_html(p)
    react = react_html(slug)
    comments = comments_html(slug)
    return f"""{head}
<body>
<div class="read-bar" aria-hidden="true"><span data-read-bar></span></div>
{article_header_html()}
<main class="art-wrap">
  {toc}
  <article>
    <header class="art-head">
      <span class="kicker">{esc(p['category'])}</span>
      <h1>{esc(p['title'])}</h1>
      <p class="art-meta">{meta_line}</p>
    </header>
    {hero}
    {summary}
    <div class="art-body">
{body_html}
    </div>
    <footer class="art-foot">
      <div class="tags">{tags}</div>
      {fine}
      {cta}
    </footer>
  </article>
  {related}
  {react}
  {share}
  {prevnext}
  {comments}
  <p class="art-back"><a href="../../">← {esc(SITE_NAME)} 목록으로</a></p>
</main>
{footer_html('../../')}
<script src="../../assets/app.js"></script>
<script src="../../assets/note-rpc.js"></script>
<script src="../../assets/post-react.js"></script>
<script src="../../assets/comments.js"></script>
</body>
</html>
"""


# ---------------------------------------------------------------- og images · rss · sitemap · robots
def make_og_images(posts):
    from PIL import Image
    OG_OUT.mkdir(parents=True, exist_ok=True)
    # 글별: 대표 이미지 1200×630 크롭
    for p in posts:
        slug = p["slug"]
        src = IMG_OUT / slug / (src_stem(p["hero"]) + ".webp")
        with Image.open(src) as im:
            im = im.convert("RGB")
            w, h = im.size
            target_ratio = 1200 / 630
            if w / h > target_ratio:
                nw = round(h * target_ratio)
                x0 = (w - nw) // 2
                im = im.crop((x0, 0, x0 + nw, h))
            else:
                nh = round(w / target_ratio)
                frac_y = 0.5
                mpos = re.match(r"\s*[\d.]+%\s+([\d.]+)%", p.get("hero_position", ""))
                if mpos:
                    frac_y = max(0.0, min(1.0, float(mpos.group(1)) / 100))
                y0 = round((h - nh) * frac_y)
                im = im.crop((0, y0, w, y0 + nh))
            im = im.resize((1200, 630), Image.LANCZOS)
            im.save(OG_OUT / f"{slug}.jpg", "JPEG", quality=86, optimize=True)


def make_home_og():
    """홈 OG 이미지 — assets/brand/og-default.png (파란 뉴랑 로고 1200×630)를 그대로 쓴다.
    예전 주소 assets/og/home.png 도 같은 그림으로 맞춰 둔다."""
    src = BRAND_DIR / "og-default.png"
    if not src.exists():
        print("[알림] assets/brand/og-default.png 가 없어 홈 OG 이미지는 건너뜁니다.")
        return
    OG_OUT.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, OG_OUT / "home.png")


def rfc822(dt):
    return dt.strftime("%a, %d %b %Y %H:%M:%S %z")


def build_rss(posts):
    items = []
    for p in posts:
        link = f"{SITE_URL}article/{p['slug']}/"
        items.append(
            "    <item>\n"
            f"      <title>{saxutils.escape(p['title'])}</title>\n"
            f"      <link>{link}</link>\n"
            f'      <guid isPermaLink="true">{link}</guid>\n'
            f"      <pubDate>{rfc822(p['dt'])}</pubDate>\n"
            f"      <category>{saxutils.escape(p['category'])}</category>\n"
            f"      <description>{saxutils.escape(p['description'])}</description>\n"
            "    </item>"
        )
    latest = posts[0]["dt"]
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n'
        "  <channel>\n"
        f"    <title>{saxutils.escape(SITE_NAME)}</title>\n"
        f"    <link>{SITE_URL}</link>\n"
        f"    <description>{saxutils.escape(SITE_DESC)}</description>\n"
        "    <language>ko</language>\n"
        f'    <atom:link href="{SITE_URL}rss.xml" rel="self" type="application/rss+xml"/>\n'
        f"    <lastBuildDate>{rfc822(latest)}</lastBuildDate>\n"
        + "\n".join(items)
        + "\n  </channel>\n</rss>\n"
    )


def build_sitemap(posts):
    urls = [
        f"  <url>\n    <loc>{SITE_URL}</loc>\n    <lastmod>{posts[0]['dt'].date().isoformat()}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>"
    ]
    for p in posts:
        urls.append(
            f"  <url>\n    <loc>{SITE_URL}article/{p['slug']}/</loc>\n"
            f"    <lastmod>{p['dt'].date().isoformat()}</lastmod>\n"
            "    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>"
        )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(urls)
        + "\n</urlset>\n"
    )


def build_robots():
    return (
        "User-agent: *\nAllow: /\nDisallow: /note/comments-admin/\n\n"
        f"Sitemap: {SITE_URL}sitemap.xml\n"
    )


# ---------------------------------------------------------------- main
def main():
    global _posts_cache
    posts = load_posts()
    if not posts:
        raise SystemExit("posts/ 에 .md 원고가 없습니다")
    _posts_cache = posts

    # 1) 글 HTML + 이미지 (읽기 시간 먼저 계산되도록 두 번 훑는다)
    for p in posts:
        optimize_image(p["slug"], p["hero"])
        _, fig_count, chars, _sections = render_body(p["slug"], p["body"])
        p["_read_min"] = max(1, round((chars + len(p.get("dek", ""))) / 600))

    home = build_home(posts)
    (ROOT / "index.html").write_text(home, "utf-8")

    for p in posts:
        slug = p["slug"]
        html_text = build_article(p)
        outdir = ART_OUT / slug
        outdir.mkdir(parents=True, exist_ok=True)
        (outdir / "index.html").write_text(html_text, "utf-8")

    # 사용하지 않는 생성 이미지 정리
    for slug, used in _used.items():
        d = IMG_OUT / slug
        for f in d.glob("*.webp"):
            if f.name not in used:
                f.unlink()

    make_og_images(posts)
    make_home_og()

    (ROOT / "sitemap.xml").write_text(build_sitemap(posts), "utf-8")
    (ROOT / "rss.xml").write_text(build_rss(posts), "utf-8")
    (ROOT / "robots.txt").write_text(build_robots(), "utf-8")

    # 보고
    print(f"빌드 완료 — 글 {len(posts)}편")
    for p in posts:
        imgs = sorted((IMG_OUT / p['slug']).glob('*.webp'))
        tot = sum(f.stat().st_size for f in imgs)
        print(f"  · {p['slug']}: 사진 {len(imgs)}장 / {tot/1024:.0f} KB / 읽기 약 {p['_read_min']}분")
    total = sum(f.stat().st_size for f in ROOT.rglob('*') if f.is_file() and '.git' not in f.parts)
    print(f"  전체 저장소(생성물 포함): {total/1024/1024:.2f} MB")


if __name__ == "__main__":
    main()
