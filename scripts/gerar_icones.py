"""Gera os ícones do app (PWA) em icones/.

Uso:  python scripts/gerar_icones.py
Desenha o kanji 柔 (de "judô") em branco sobre azul, com uma faixa preta.
Precisa de uma fonte japonesa (Yu Gothic, padrão no Windows).
"""
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "icones")
FONTES = ["C:/Windows/Fonts/YuGothB.ttc", "C:/Windows/Fonts/msgothic.ttc"]
AZUL, BRANCO, PRETO = (31, 79, 209), (255, 255, 255), (22, 23, 26)


def fonte(tam):
    for f in FONTES:
        if os.path.exists(f):
            return ImageFont.truetype(f, tam)
    raise SystemExit("Fonte japonesa não encontrada: " + ", ".join(FONTES))


def desenhar(tam, maskable):
    escala = 4  # desenha grande e reduz, para bordas suaves
    S = tam * escala
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, S, S], fill=AZUL)  # o sistema recorta a forma
        area = 0.62  # conteúdo dentro da zona segura (80% central)
    else:
        d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=AZUL)
        area = 0.78
    # faixa (obi) atravessando a parte de baixo
    faixa_y = int(S * (0.5 + area * 0.30))
    faixa_h = int(S * area * 0.11)
    x0 = 0 if maskable else int(S * 0.0)
    d.rectangle([x0, faixa_y, S, faixa_y + faixa_h], fill=PRETO)
    # kanji
    f = fonte(int(S * area * 0.78))
    bbox = d.textbbox((0, 0), "柔", font=f)
    w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
    x = (S - w) / 2 - bbox[0]
    y = (S - h) / 2 - bbox[1] - S * area * 0.06
    d.text((x, y), "柔", font=f, fill=BRANCO)
    return img.resize((tam, tam), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    for tam in (192, 512):
        desenhar(tam, False).save(os.path.join(OUT, f"icone-{tam}.png"))
        desenhar(tam, True).save(os.path.join(OUT, f"icone-maskable-{tam}.png"))
    desenhar(180, True).convert("RGB").save(os.path.join(OUT, "apple-touch-icon.png"))
    desenhar(48, False).save(os.path.join(OUT, "favicon.png"))
    print("ícones gerados em", OUT)


if __name__ == "__main__":
    main()
