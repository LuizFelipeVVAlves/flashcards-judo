"""Extrai as fotos de cada golpe da apostila e gera o catálogo dos flashcards.

Uso:  python scripts/extrair_golpes.py apostilajudo.pdf

Cada página da apostila é uma única imagem (755x1069) com até 3 "faixas" de
golpe (linhas A, B, C). Cada faixa tem até 3 fotos em sequência. O script
detecta as fotos de cada faixa, junta-as lado a lado (sem os rótulos verticais
impressos entre elas, que entregariam a resposta) e salva em imagens/golpes/.
"""
import json
import os
import re
import sys
import unicodedata

import pymupdf
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_IMG = os.path.join(ROOT, "imagens", "golpes")
OUT_DATA = os.path.join(ROOT, "data")

# Faixa vertical (y) de cada linha de fotos na página.
SLOTS = {"A": (144, 400), "B": (474, 731), "C": (805, 1065)}

# Primeira página de cada faixa (kyu); vale até a próxima.
FAIXAS = [
    (3, "Cinza", "7º kyu"),
    (14, "Azul", "6º kyu"),
    (21, "Amarela", "5º kyu"),
    (26, "Laranja", "4º kyu"),
    (34, "Verde", "3º kyu"),
    (43, "Roxa", "2º kyu"),
    (49, "Marrom", "1º kyu"),
]

NW, KW, UK, RE, NK = "Nage waza", "Katame waza", "Ukemi", "Rei e Shisei", "Nage no Kata"

# (página, linha, foto|None, nome, aliases, grupo, subgrupo, observação)
# foto=None -> todas as fotos da linha; foto=i -> só a i-ésima (0-based).
G = [
    (6, "A", None, "Ritsu rei", [], RE, "Rei (saudação)", "De pé"),
    (6, "B", None, "Za rei", [], RE, "Rei (saudação)", "Ajoelhado"),
    (7, "A", None, "Ushiro ukemi", [], UK, "Ukemi", "Posição 1 – sentado"),
    (7, "B", None, "Ushiro ukemi", [], UK, "Ukemi", "Posição 2 – agachado"),
    (7, "C", None, "Ushiro ukemi", [], UK, "Ukemi", "Posição 3 – de pé"),
    (8, "A", None, "Yoko ukemi", [], UK, "Ukemi", "Posição 1 – deitado"),
    (8, "B", None, "Mae ukemi", [], UK, "Ukemi", "Posição 1 – ajoelhado"),
    (8, "C", None, "Zempo kaiten ukemi", ["zenpo kaiten ukemi"], UK, "Ukemi", ""),
    (9, "A", None, "O soto gari", [], NW, "Ashi waza", ""),
    (9, "B", None, "Koshi guruma", [], NW, "Koshi waza", ""),
    (9, "C", None, "Ippon seoi nage", ["ipon seoi nage"], NW, "Te waza", ""),
    (10, "A", None, "Hon kesa gatame", [], KW, "Osae waza", ""),
    (11, "A", 0, "Shizen hon tai", ["shizenhontai"], RE, "Shisei (postura)", "Postura natural"),
    (11, "A", 1, "Migi shizen tai", ["migui shizen tai"], RE, "Shisei (postura)", "Postura natural"),
    (11, "A", 2, "Hidari shizen tai", [], RE, "Shisei (postura)", "Postura natural"),
    (11, "B", 0, "Jigo hon tai", ["jigohontai"], RE, "Shisei (postura)", "Postura de defesa"),
    (11, "B", 1, "Hidari jigo tai", [], RE, "Shisei (postura)", "Postura de defesa"),
    (11, "B", 2, "Migi jigo tai", ["migui jigo tai"], RE, "Shisei (postura)", "Postura de defesa"),
    (11, "C", None, "O goshi", [], NW, "Koshi waza", ""),
    (12, "A", None, "Yoko shiho gatame", ["yoko shiro gatame"], KW, "Osae waza", ""),
    (15, "A", None, "Yoko ukemi", [], UK, "Ukemi", "Posição 2 – agachado"),
    (15, "B", None, "Yoko ukemi", [], UK, "Ukemi", "Posição 3 – de pé"),
    (15, "C", None, "Mae ukemi", [], UK, "Ukemi", "Posição 2 – agachado"),
    (16, "A", None, "Mae ukemi", [], UK, "Ukemi", "Posição 3 – de pé"),
    (16, "B", None, "O uchi gari", [], NW, "Ashi waza", ""),
    (16, "C", None, "Kami shiho gatame", ["kami shiro gatame"], KW, "Osae waza", ""),
    (19, "A", None, "De ashi harai", ["de ashi barai"], NW, "Ashi waza", ""),
    (19, "B", None, "Uki goshi", [], NW, "Koshi waza", ""),
    (19, "C", None, "Morote seoi nage", [], NW, "Te waza", ""),
    (20, "A", None, "Tate shiho gatame", ["tate shiro gatame"], KW, "Osae waza", ""),
    (22, "A", None, "Sasae tsuri komi ashi", ["sassae tsuri komi ashi"], NW, "Ashi waza", ""),
    (22, "B", None, "Tsuri komi goshi", [], NW, "Koshi waza", ""),
    (22, "C", None, "Tai otoshi", [], NW, "Te waza", ""),
    (23, "A", None, "Ushiro kesa gatame", [], KW, "Osae waza", ""),
    (24, "A", None, "Ko uchi gari", [], NW, "Ashi waza", ""),
    (24, "B", None, "Hiza guruma", [], NW, "Ashi waza", ""),
    (24, "C", None, "Sode tsuri komi goshi", [], NW, "Koshi waza", ""),
    (25, "A", None, "Eri seoi nage", [], NW, "Te waza", ""),
    (25, "B", None, "Makura kesa gatame", [], KW, "Osae waza", ""),
    (25, "C", None, "Kuzure kesa gatame", [], KW, "Osae waza", ""),
    (27, "A", None, "Okuri ashi harai", ["okuri ashi barai"], NW, "Ashi waza", ""),
    (27, "B", None, "Ko soto gari", [], NW, "Ashi waza", ""),
    (27, "C", None, "Harai goshi", [], NW, "Koshi waza", ""),
    (28, "A", None, "Tani otoshi", [], NW, "Yoko sutemi waza", ""),
    (28, "C", None, "Kata gatame", [], KW, "Osae waza", ""),
    (29, "A", None, "Kuzure kami shiho gatame", ["kuzure kami shiro gatame"], KW, "Osae waza", ""),
    (29, "B", None, "Juji gatame", ["ude hishigi juji gatame"], KW, "Kansetsu waza", "Na guarda"),
    (29, "C", None, "Juji gatame", ["ude hishigi juji gatame"], KW, "Kansetsu waza", "Partindo de tate shiho gatame"),
    (30, "A", None, "Nami juji jime", [], KW, "Shime waza", ""),
    (30, "B", None, "Kata juji jime", [], KW, "Shime waza", ""),
    (30, "C", None, "Gyaku juji jime", [], KW, "Shime waza", ""),
    (32, "A", None, "Hane goshi", [], NW, "Koshi waza", ""),
    (32, "B", None, "Seoi otoshi", [], NW, "Te waza", ""),
    (32, "C", None, "Morote gari", [], NW, "Te waza", ""),
    (33, "A", None, "Kibisu gaeshi", ["kibizu gaeshi"], NW, "Te waza", ""),
    (33, "B", None, "Kuchiki taoshi", ["kushiki taoshi"], NW, "Te waza", ""),
    (33, "C", None, "Sode kesa gatame", [], KW, "Osae waza", ""),
    (35, "A", None, "Ko soto gake", [], NW, "Ashi waza", ""),
    (35, "B", None, "Uchi mata", [], NW, "Ashi waza", ""),
    (35, "C", None, "O soto guruma", [], NW, "Ashi waza", ""),
    (36, "A", None, "Ushiro goshi", [], NW, "Koshi waza", ""),
    (36, "B", None, "Sukui nage", [], NW, "Te waza", "1ª forma"),
    (36, "C", None, "Sukui nage", [], NW, "Te waza", "2ª forma"),
    (37, "A", None, "Kata guruma", [], NW, "Te waza", ""),
    (37, "B", None, "Tawara gaeshi", [], NW, "Ma sutemi waza", ""),
    (37, "C", None, "Tomoe nage", [], NW, "Ma sutemi waza", ""),
    (38, "A", None, "Ko uchi makikomi", ["kouchi makikomi"], NW, "Yoko sutemi waza", ""),
    (38, "B", None, "O soto makikomi", [], NW, "Yoko sutemi waza", ""),
    (38, "C", None, "Ude garami", [], KW, "Kansetsu waza", ""),
    (39, "A", None, "Hadaka jime", [], KW, "Shime waza", ""),
    (39, "B", None, "Koshi jime", [], KW, "Shime waza", ""),
    (40, "A", None, "Ashi guruma", [], NW, "Ashi waza", ""),
    (40, "B", None, "Harai tsuri komi ashi", [], NW, "Ashi waza", ""),
    (40, "C", None, "O soto otoshi", [], NW, "Ashi waza", ""),
    (41, "A", None, "Tsuri goshi", [], NW, "Koshi waza", ""),
    (41, "B", None, "Sumi otoshi", [], NW, "Te waza", ""),
    (41, "C", None, "Kataha jime", [], KW, "Shime waza", ""),
    (42, "A", None, "Okuri eri jime", [], KW, "Shime waza", ""),
    (42, "B", None, "Sankaku jime", [], KW, "Shime waza", ""),
    (42, "C", None, "Tsukkomi jime", ["tsukomi jime"], KW, "Shime waza", ""),
    (44, "A", None, "Ura nage", [], NW, "Ma sutemi waza", ""),
    (44, "B", None, "Hane makikomi", [], NW, "Yoko sutemi waza", ""),
    (44, "C", None, "Uki waza", [], NW, "Yoko sutemi waza", ""),
    (45, "A", None, "Yoko otoshi", [], NW, "Yoko sutemi waza", ""),
    (45, "B", None, "Yoko gake", [], NW, "Yoko sutemi waza", ""),
    (45, "C", None, "Ryote jime", [], KW, "Shime waza", ""),
    (46, "A", None, "Ude gatame", ["ude hishigi ude gatame"], KW, "Kansetsu waza", ""),
    (46, "B", None, "Waki gatame", ["ude hishigi waki gatame"], KW, "Kansetsu waza", ""),
    (46, "C", None, "Hiza gatame", ["ude hishigi hiza gatame"], KW, "Kansetsu waza", ""),
    (48, "A", 0, "Uki otoshi", [], NK, "Te waza", "Nage no Kata – 1ª série"),
    (48, "A", 1, "Seoi nage", ["ippon seoi nage"], NK, "Te waza", "Nage no Kata – 1ª série"),
    (48, "A", 2, "Kata guruma", [], NK, "Te waza", "Nage no Kata – 1ª série"),
    (48, "B", 0, "Uki goshi", [], NK, "Koshi waza", "Nage no Kata – 2ª série"),
    (48, "B", 1, "Harai goshi", [], NK, "Koshi waza", "Nage no Kata – 2ª série"),
    (48, "B", 2, "Tsuri komi goshi", [], NK, "Koshi waza", "Nage no Kata – 2ª série"),
    (48, "C", 0, "Okuri ashi harai", ["okuri ashi barai"], NK, "Ashi waza", "Nage no Kata – 3ª série"),
    (48, "C", 1, "Sasae tsuri komi ashi", ["sassae tsuri komi ashi"], NK, "Ashi waza", "Nage no Kata – 3ª série"),
    (48, "C", 2, "Uchi mata", [], NK, "Ashi waza", "Nage no Kata – 3ª série"),
    (50, "A", None, "O guruma", [], NW, "Ashi waza", ""),
    (50, "B", None, "Tsubame gaeshi", ["tsubami gaeshi"], NW, "Ashi waza", ""),
    (50, "C", None, "Utsuri goshi", [], NW, "Koshi waza", ""),
    (51, "A", None, "Uki otoshi", [], NW, "Te waza", ""),
    (51, "B", None, "Obi tori gaeshi", [], NW, "Ma sutemi waza", ""),
    (51, "C", None, "Yoko wakare", ["yoko wakari"], NW, "Yoko sutemi waza", ""),
    (52, "A", None, "Yoko guruma", [], NW, "Yoko sutemi waza", ""),
    (52, "B", None, "Soto makikomi", [], NW, "Yoko sutemi waza", ""),
    (52, "C", None, "Uchi makikomi", ["uti makikomi"], NW, "Yoko sutemi waza", ""),
    (53, "A", None, "Kani basami", ["kani bassami"], NW, "Yoko sutemi waza", ""),
    (53, "B", None, "Kawazu gake", [], NW, "Yoko sutemi waza", ""),
    (53, "C", None, "Utsushi goshi", [], NW, "Koshi waza", "Nome como grafado na apostila"),
    (54, "A", None, "Hiza gatame", ["ude hishigi hiza gatame"], KW, "Kansetsu waza", ""),
    (54, "B", None, "Hara gatame", ["ude hishigi hara gatame"], KW, "Kansetsu waza", ""),
    (54, "C", None, "Sode guruma jime", [], KW, "Shime waza", ""),
    (55, "A", None, "Jigoku jime", ["gygoku jime", "gigoku jime"], KW, "Shime waza", ""),
]


def slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def faixa_da_pagina(p):
    atual = FAIXAS[0]
    for f in FAIXAS:
        if p >= f[0]:
            atual = f
    return atual


def runs(flags, min_len):
    out, start = [], None
    for i, f in enumerate(list(flags) + [False]):
        if f and start is None:
            start = i
        elif not f and start is not None:
            if i - start >= min_len:
                out.append((start, i))
            start = None
    return out


def fotos_da_linha(page, slot):
    """Retorna as caixas (x0, y0, x1, y1) das fotos de uma linha, da esquerda p/ direita."""
    W, H = page.size
    px = page.load()
    y0, y1 = SLOTS[slot]
    y1 = min(y1, H)
    bg = px[5, (y0 + y1) // 2]

    def is_content(x, y):
        c = px[x, y]
        return max(abs(c[0] - bg[0]), abs(c[1] - bg[1]), abs(c[2] - bg[2])) > 10

    # Linhas que cruzam a página toda são faixas de título: ignorar.
    linhas_ok = [y for y in range(y0, y1)
                 if sum(is_content(x, y) for x in range(0, W, 5)) < 0.95 * (W / 5)]
    if not linhas_ok:
        return []
    col_frac = [sum(is_content(x, y) for y in linhas_ok[::2]) / len(linhas_ok[::2]) for x in range(W)]
    boxes = []
    for xa, xb in runs([f > 0.3 for f in col_frac], 60):
        row_frac = {y: sum(is_content(x, y) for x in range(xa, xb, 2)) / len(range(xa, xb, 2))
                    for y in linhas_ok}
        ys = [y for y in linhas_ok if row_frac[y] > 0.3]
        if len(ys) < 40:
            continue
        boxes.append((xa, min(ys), xb, max(ys) + 1))
    return boxes


def aparar(img):
    """Remove linhas quase brancas no topo e na base da foto."""
    px = img.load()
    W, H = img.size

    def branca(y):
        return all(min(px[x, y]) > 238 for x in range(0, W, 3))

    top, bot = 0, H
    while top < bot - 20 and branca(top):
        top += 1
    while bot > top + 20 and branca(bot - 1):
        bot -= 1
    return img.crop((0, top, W, bot))


def compor(page, boxes, gap=10):
    fotos = [aparar(page.crop(b)) for b in boxes]
    h = max(f.height for f in fotos)
    w = sum(f.width for f in fotos) + gap * (len(fotos) - 1)
    out = Image.new("RGB", (w, h), (255, 255, 255))
    x = 0
    for f in fotos:
        out.paste(f, (x, (h - f.height) // 2))
        x += f.width + gap
    return out


def main(pdf):
    # Recria a pasta de imagens do zero para não sobrar arquivo antigo.
    if os.path.isdir(OUT_IMG):
        import shutil
        shutil.rmtree(OUT_IMG)
    os.makedirs(OUT_IMG, exist_ok=True)
    os.makedirs(OUT_DATA, exist_ok=True)
    doc = pymupdf.open(pdf)
    cache = {}
    catalogo = []
    for n, (pg, slot, foto, nome, aliases, grupo, sub, obs) in enumerate(G, 1):
        if pg not in cache:
            xref = doc[pg - 1].get_images()[0][0]
            import io
            cache[pg] = Image.open(io.BytesIO(doc.extract_image(xref)["image"])).convert("RGB")
        page = cache[pg]
        boxes = fotos_da_linha(page, slot)
        if not boxes:
            raise SystemExit(f"Nenhuma foto encontrada: p{pg} {slot} {nome}")
        if foto is not None:
            boxes = [boxes[foto]]
        img = compor(page, boxes)
        faixa = faixa_da_pagina(pg)
        _, cor, kyu = faixa
        pasta = f"{FAIXAS.index(faixa) + 1}-{slug(cor)}"
        os.makedirs(os.path.join(OUT_IMG, pasta), exist_ok=True)
        arq = f"{pasta}/{n:03d}-{slug(nome)}.jpg"
        img.save(os.path.join(OUT_IMG, arq), quality=92)
        catalogo.append({
            "id": n,
            "nome": nome,
            "aliases": aliases,
            "grupo": grupo,
            "subgrupo": sub,
            "obs": obs,
            "faixa": cor,
            "kyu": kyu,
            "pagina": pg,
            "fotos": len(boxes),
            "imagem": f"imagens/golpes/{arq}",
        })
        print(f"{arq:40s} p{pg:02d}{slot} fotos={len(boxes)} {img.size}")
    with open(os.path.join(OUT_DATA, "golpes.json"), "w", encoding="utf-8") as f:
        json.dump(catalogo, f, ensure_ascii=False, indent=2)
    with open(os.path.join(OUT_DATA, "golpes.js"), "w", encoding="utf-8") as f:
        f.write("// Gerado por scripts/extrair_golpes.py — não editar à mão.\n")
        f.write("window.GOLPES = ")
        json.dump(catalogo, f, ensure_ascii=False, indent=1)
        f.write(";\n")
    print(len(catalogo), "cartões")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "apostilajudo.pdf"))
