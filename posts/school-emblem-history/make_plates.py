#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""초등 교표 역사 글용 자체 제작 도판 3종 (연표·家紋/校章 비교·리디자인 비교)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent
REV = OUT.parents[1] / "_review"
F = "/workspace/.fonts/Pretendard-"
CJK = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"

BG = (247, 242, 232); INK = (25, 31, 40); MUTED = (78, 89, 104)
SUBTLE = (107, 118, 132); CARD = (255, 255, 255); LINE = (229, 221, 206); BLUE = (28, 59, 181)

_cache = {}
def font(weight, size, cjk=False):
    key = (weight, size, cjk)
    if key not in _cache:
        _cache[key] = ImageFont.truetype(CJK if cjk else F + weight + ".otf", size)
    return _cache[key]

def is_cjk(ch):
    o = ord(ch)
    return (0x2E80 <= o <= 0x9FFF) or (0xF900 <= o <= 0xFAFF) or (0x3000 <= o <= 0x30FF) or (0xFF00 <= o <= 0xFFEF)

def runs(text):
    out = []
    for ch in text:
        c = is_cjk(ch) and ch not in "·…"
        if out and out[-1][0] == c: out[-1][1] += ch
        else: out.append([c, ch])
    return out

def text_w(text, weight, size):
    w = 0
    for c, seg in runs(text):
        w += font(weight, size, c).getlength(seg)
    return w

def draw_text(d, xy, text, weight, size, fill):
    x, y = xy
    for c, seg in runs(text):
        f = font(weight, size, c)
        d.text((x, y), seg, font=f, fill=fill, stroke_width=1 if (c and weight in ("Bold", "ExtraBold", "SemiBold")) else 0, stroke_fill=fill)
        x += f.getlength(seg)
    return x

def wrap(d, text, weight, size, maxw):
    lines, cur = [], ""
    for word in text.split(" "):
        t = (cur + " " + word).strip()
        if text_w(t, weight, size) <= maxw:
            cur = t
        else:
            if cur: lines.append(cur)
            cur = ""
            # too-long single word → char break
            if text_w(word, weight, size) > maxw:
                for ch in word:
                    if text_w(cur + ch, weight, size) <= maxw: cur += ch
                    else:
                        lines.append(cur); cur = ch
            else:
                cur = word
    if cur: lines.append(cur)
    return lines

def draw_wrapped(d, xy, text, weight, size, fill, maxw, lh, max_lines=None):
    x, y = xy
    lines = wrap(d, text, weight, size, maxw)
    if max_lines and len(lines) > max_lines:
        lines = lines[:max_lines]
        lines[-1] = lines[-1].rstrip() + "…"
    for ln in lines:
        draw_text(d, (x, y), ln, weight, size, fill)
        y += lh
    return y

# ---------------------------------------------------------------- 1) 연표
def plate_timeline():
    W, H = 1280, 800
    im = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(im)
    draw_text(d, (58, 36), "뉴랑 작업실 · 교표 기록", "SemiBold", 20, BLUE)
    draw_text(d, (58, 68), "한국 교표의 순서 1885 → 2026", "ExtraBold", 52, INK)
    draw_text(d, (58, 136), "근대 학교의 모표에서 초등학교 교표 리디자인까지", "Medium", 22, MUTED)
    cards = [
        ("1885~1905", "근대 학교와 모표", "배재학당(1885)·이화학당(1886)·숭실학당(1897). 두루마기 교복에 교모, 학교를 하나로 묶어 준 것은 모표. 교표 문자는 한자, 일부 선교사 학교는 알파벳."),
        ("1914", "이화 '대학예과' 교표", "현존하는 가장 오래된 이화 교표. 흰 배꽃 다섯 잎에 '이화중학부', 가운데 원에 1914."),
        ("1930", "이화 교표 제정", "교장 대리 밴플리트가 직접 디자인. 배꽃 다섯 잎 안에 태극, 남대문, 십자가."),
        ("1937", "교표개정령", "조선총독부가 사립학교에 내려보냄. 태극·무궁화·십자가가 지워지고 난초, 솔방울, 교명만 남음."),
        ("1941", "국민학교령", "심상소학교가 국민학교로. 일제는 패전 뒤 되돌렸지만 우리나라는 1996년까지 사용."),
        ("1962", "교표 문자도 한글로", "한글 전용화 정책을 계기로 한자에서 한글로. 1970년대 이후 한글·영문 병용 증가."),
        ("1996", "국민학교 → 초등학교", "교육법 일부개정(법률 제5069호) 1995.12.29 공포 · 1996.3.1 시행."),
        ("2017~", "교표 리디자인", "욱일기 연상 문양을 걷어내고 설문·공모·투표·학교운영위 심의를 거쳐 새 교표로."),
    ]
    cw, ch, gap = 276, 244, 20
    x0 = (W - (cw * 4 + gap * 3)) // 2
    ys = [186, 456]
    for i, (year, title, body) in enumerate(cards):
        col, row = i % 4, i // 4
        x, y = x0 + col * (cw + gap), ys[row]
        d.rounded_rectangle([x, y, x + cw, y + ch], radius=18, fill=CARD, outline=LINE, width=2)
        yw = text_w(year, "Bold", 19) + 24
        d.rounded_rectangle([x + 18, y + 18, x + 18 + yw, y + 48], radius=15, fill=BLUE)
        draw_text(d, (x + 30, y + 23), year, "Bold", 19, (255, 255, 255))
        draw_text(d, (x + cw - 38, y + 20), f"{i+1}", "ExtraBold", 22, (210, 203, 190))
        draw_text(d, (x + 18, y + 62), title, "Bold", 22, INK)
        draw_wrapped(d, (x + 18, y + 100), body, "Regular", 15, MUTED, cw - 36, 22, max_lines=6)
    draw_text(d, (58, 742), "출처: 표준국어대사전 · 울산교육디지털박물관 · 이화여대 교표 소개 · 국가법령정보센터(법률 제5069호) · 언론 보도 종합", "Regular", 15, SUBTLE)
    im.save(OUT / "emblem_timeline.webp", "WEBP", quality=88, method=6)

# ---------------------------------------------------------------- 2) 家紋·校章·한국 교표
def plate_kamon():
    W, H = 1200, 800
    im = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(im)
    draw_text(d, (48, 32), "이미지로 비교", "SemiBold", 20, BLUE)
    draw_text(d, (48, 60), "일본 家紋·校章, 그리고 한국 초등학교 교표", "ExtraBold", 44, INK)
    draw_text(d, (48, 118), "家紋은 집안을, 校章은 학교를 상징합니다. 한국 교표는 글자를 중심에 두는 도안이 많습니다.", "Medium", 19, MUTED)
    cols = [
        ("家紋 (가몬)", "일본에서 집안을 나타내는 문양", [
            (REV / "emblem_new/Gokan_no_uchi_umebachi.png", "梅鉢 (매화꽃잎)"),
            (REV / "emblem_new/Chigai_takanoha.png", "鷹の羽 (매의 날개)"),
            (REV / "emblem_new/丸に頭合わせ三つ五三桐.png", "五三桐 (오동잎)"),
        ]),
        ("校章 (교장)", "일본 학교를 상징하는 문장", [
            (REV / "emblem_hires/tsukuba.png", "쓰쿠바대 — 오삼동(五三桐葉型)"),
            (REV / "emblem_hires/gakugei.png", "도쿄가쿠게이대 — 사자자리·태양"),
            (OUT / "murakami_emblem.webp", "무라카미 제1중 — 文·中"),
        ]),
        ("한국 학교 교표", "글자(한글·한자)를 중심으로 한 도안", [
            (OUT / "dolma_compare.webp", "돌마초등학교 (성남 분당)"),
            (OUT / "hawon_compare.webp", "하원초등학교 (성남)"),
            (REV / "emblem_hires/soongsil.png", "숭실대학교 — 1897"),
        ]),
    ]
    col_w = 368; x0 = 48
    for ci, (head, sub, items) in enumerate(cols):
        cx = x0 + ci * (col_w + 24)
        d.rounded_rectangle([cx, 168, cx + col_w, 726], radius=22, fill=(255, 255, 255), outline=LINE, width=2)
        draw_text(d, (cx + 20, 184), head, "ExtraBold", 26, INK)
        draw_text(d, (cx + 20, 220), sub, "Regular", 15, SUBTLE)
        for ti, (src, label) in enumerate(items):
            ty = 252 + ti * 156
            d.rounded_rectangle([cx + 20, ty, cx + 148, ty + 132], radius=14, fill=(244, 242, 238))
            s = Image.open(src).convert("RGBA"); s.thumbnail((118, 112), Image.LANCZOS)
            im.paste(s, (cx + 20 + (128 - s.width) // 2, ty + (132 - s.height) // 2), s)
            draw_wrapped(d, (cx + 162, ty + 30), label, "SemiBold", 17, INK, 190, 24, max_lines=3)
    draw_text(d, (48, 742), "이미지: Wikimedia Commons — 梅鉢·鷹の羽 CC0 / 五三桐 CC BY-SA 4.0 / 쓰쿠바·가쿠게이·무라카미·숭실 퍼블릭 도메인. 돌마초·하원초 교표는 뉴랑 디자인 제작물.", "Regular", 14, SUBTLE)
    draw_text(d, (48, 764), "비교·이해를 돕기 위한 도판입니다. 각 교표·문장의 권리는 해당 학교와 저작권자에게 있습니다.", "Regular", 14, SUBTLE)
    im.save(OUT / "emblem_kamon_compare.webp", "WEBP", quality=88, method=6)

# ---------------------------------------------------------------- 3) 기존 vs 리디자인
def plate_change():
    W, H = 1200, 720
    im = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(im)
    draw_text(d, (48, 32), "표로 보기", "SemiBold", 20, BLUE)
    draw_text(d, (48, 60), "기존 교표 vs 최근 리디자인", "ExtraBold", 46, INK)
    draw_text(d, (48, 124), "2017년 이후 새로 바꾼 교표에서 반복해서 보이는 변화", "Medium", 19, MUTED)
    rows = [
        ("문자", "한자 학교명, 복잡한 획", "한글 학교명·자모를 심볼로"),
        ("문양", "무궁화·월계관·태양 광선 반복", "지역 산·바다·섬 등 고유 상징"),
        ("형태", "세밀한 선, 대칭 장식", "굵은 외곽선, 원형 테두리, 기하학"),
        ("색상", "녹색·파랑·금색 관습", "2~4색과 의미 체계"),
        ("활용", "교기·현판·문서", "홈페이지·운동복·배지·스티커"),
    ]
    top = 168; row_h = 84
    d.rounded_rectangle([220, top, 640, top + 52], radius=14, fill=(232, 227, 216))
    draw_text(d, (244, top + 10), "기존 교표", "Bold", 24, INK)
    d.rounded_rectangle([700, top, 1152, top + 52], radius=14, fill=BLUE)
    draw_text(d, (724, top + 10), "최근 리디자인", "Bold", 24, (255, 255, 255))
    for i, (k, a, b) in enumerate(rows):
        y = top + 70 + i * row_h
        d.rounded_rectangle([48, y, 164, y + 62], radius=14, fill=(240, 235, 224))
        draw_text(d, (80, y + 15), k, "Bold", 23, INK)
        d.rounded_rectangle([220, y, 640, y + 62], radius=14, fill=(255, 255, 255), outline=LINE, width=2)
        draw_text(d, (244, y + 17), a, "Medium", 21, MUTED)
        d.rounded_rectangle([700, y, 1152, y + 62], radius=14, fill=(255, 255, 255), outline=LINE, width=2)
        draw_text(d, (724, y + 17), b, "SemiBold", 21, INK)
        ax, ay = 668, y + 31
        d.line([(654, ay), (682, ay)], fill=BLUE, width=4)
        d.polygon([(682, ay - 7), (694, ay), (682, ay + 7)], fill=BLUE)
    draw_text(d, (48, 684), "출처: 뉴랑 작업실 정리 (본문 비교표 그대로)", "Regular", 15, SUBTLE)
    im.save(OUT / "emblem_change_compare.webp", "WEBP", quality=88, method=6)

if __name__ == "__main__":
    plate_timeline(); plate_kamon(); plate_change(); print("plates done")

# ---------------------------------------------------------------- 4) 대표 이미지(hero)
def plate_hero():
    W, H = 1280, 800
    im = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(im)
    draw_text(d, (72, 60), "뉴랑 작업실 · 교표 기록", "SemiBold", 22, BLUE)
    draw_text(d, (72, 112), "교표, 어디서 왔을까", "ExtraBold", 82, INK)
    draw_text(d, (72, 222), "1885 배재학당에서 2026 초등학교 교표 리디자인까지", "Medium", 28, MUTED)
    # left big 校標
    d.rounded_rectangle([72, 312, 520, 690], radius=28, fill=BLUE)
    draw_text(d, (112, 352), "校標", "ExtraBold", 150, (255, 255, 255))
    draw_text(d, (116, 548), "교표 · 校標", "SemiBold", 34, (214, 223, 250))
    draw_text(d, (116, 600), "학교를 상징하는 무늬를 새긴 휘장", "Regular", 22, (214, 223, 250))
    # right milestones
    items = [("1885", "배재학당, 근대 학교의 시작"), ("1941", "국민학교령"), ("1996", "국민학교 → 초등학교"), ("2017~", "교표 리디자인")]
    for i, (y, t) in enumerate(items):
        yy = 312 + i * 96
        d.rounded_rectangle([560, yy, 1208, yy + 80], radius=18, fill=CARD, outline=LINE, width=2)
        yw = text_w(y, "ExtraBold", 34)
        draw_text(d, (588, yy + 20), y, "ExtraBold", 34, BLUE)
        draw_text(d, (588 + 150, yy + 24), t, "Bold", 26, INK)
    draw_text(d, (72, 730), "초등학교 교표의 기원과 리디자인 기록", "Regular", 20, SUBTLE)
    im.save(OUT / "emblem_hero.webp", "WEBP", quality=88, method=6)

if __name__ == "__main__":
    plate_hero()
