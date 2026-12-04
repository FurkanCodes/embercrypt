"""Border + enclosed pure-white hole background removal & crop for hero art."""
import sys
from collections import deque
from pathlib import Path
from PIL import Image


def cutout_hero(src_path: str, dst_path: str, target_h: int = 520) -> None:
    img = Image.open(src_path).convert("RGBA")
    w, h = img.size
    pix = img.load()

    def is_bg(r: int, g: int, b: int) -> bool:
        return r > 226 and g > 226 and b > 226 and (max(r, g, b) - min(r, g, b)) < 26

    def is_pure_hole(r: int, g: int, b: int) -> bool:
        return r > 240 and g > 240 and b > 240 and (max(r, g, b) - min(r, g, b)) < 14

    removed = [[False] * w for _ in range(h)]
    q: deque[tuple[int, int]] = deque()

    # 1. Border-connected flood fill
    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = pix[x, y]
            if is_bg(r, g, b):
                removed[y][x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not removed[y][x]:
                r, g, b, _ = pix[x, y]
                if is_bg(r, g, b):
                    removed[y][x] = True
                    q.append((x, y))

    while q:
        cx, cy = q.popleft()
        pix[cx, cy] = (0, 0, 0, 0)
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h and not removed[ny][nx]:
                r, g, b, _ = pix[nx, ny]
                if is_bg(r, g, b):
                    removed[ny][nx] = True
                    q.append((nx, ny))

    # 2. Enclosed pure-white background gaps (between arms/staff/cape/boots)
    hole_seen = [[False] * w for _ in range(h)]
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            if removed[y][x] or hole_seen[y][x]:
                continue
            r, g, b, _ = pix[x, y]
            if not is_pure_hole(r, g, b):
                continue
            comp: list[tuple[int, int]] = []
            hq: deque[tuple[int, int]] = deque([(x, y)])
            hole_seen[y][x] = True
            while hq:
                cx, cy = hq.popleft()
                comp.append((cx, cy))
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h and not removed[ny][nx] and not hole_seen[ny][nx]:
                        nr, ng, nb, _ = pix[nx, ny]
                        if is_bg(nr, ng, nb):
                            hole_seen[ny][nx] = True
                            hq.append((nx, ny))
            if len(comp) >= 35:
                for hx, hy in comp:
                    removed[hy][hx] = True
                    pix[hx, hy] = (0, 0, 0, 0)

    # 3. 1px edge de-fringe on remaining foreground pixels bordering removed bg
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = pix[x, y]
            if a == 0:
                continue
            touches_bg = any(
                removed[y + dy][x + dx]
                for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1))
            )
            if touches_bg and r > 175 and g > 175 and b > 175:
                lum = (r + g + b) / 3.0
                new_a = max(0, min(255, int(255 * (1.0 - (lum - 175.0) / 80.0))))
                pix[x, y] = (int(r * 0.7), int(g * 0.7), int(b * 0.7), new_a)

    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)
    cw, ch = img.size
    if ch > 0:
        scale = target_h / ch
        img = img.resize((max(1, int(cw * scale)), target_h), Image.Resampling.LANCZOS)

    Path(dst_path).parent.mkdir(parents=True, exist_ok=True)
    img.save(dst_path, "PNG", optimize=True)
    print(f"Cutout saved: {dst_path} ({img.size[0]}x{img.size[1]})")


if __name__ == "__main__":
    args = sys.argv[1:]
    for i in range(0, len(args), 2):
        cutout_hero(args[i], args[i + 1])
