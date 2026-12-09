from pathlib import Path
from PIL import Image, ImageDraw

OUT_DIR = Path(__file__).resolve().parent.parent / "public" / "icons"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def create_app_icon(target_size: int, filename: str, maskable: bool = False) -> None:
    scale = 4
    size = target_size * scale

    # Background gradient
    bg = Image.new("RGBA", (size, size), (10, 14, 23, 255))
    bg_draw = ImageDraw.Draw(bg)
    for y in range(size):
        t = y / max(1, size - 1)
        r = int(10 + t * 8)
        g = int(15 + t * 18)
        b = int(28 + t * 24)
        bg_draw.line([(0, y), (size, y)], fill=(r, g, b, 255))

    # Subtle radial emerald glow
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    cx, cy = int(size * 0.72), int(size * 0.24)
    max_rad = int(size * 0.65)
    for r_step in range(max_rad, 0, -8):
        alpha = int(60 * (1 - r_step / max_rad) ** 2)
        glow_draw.ellipse(
            [cx - r_step, cy - r_step, cx + r_step, cy + r_step],
            fill=(16, 185, 129, alpha),
        )
    bg = Image.alpha_composite(bg, glow)

    # Ring overlay composited with real alpha
    ring_layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ring_draw = ImageDraw.Draw(ring_layer)
    ring_margin = int(size * (0.25 if maskable else 0.19))
    ring_bbox = [ring_margin, ring_margin, size - ring_margin, size - ring_margin]
    stroke = max(12, int(size * 0.068))
    ring_draw.arc(ring_bbox, start=0, end=360, fill=(255, 255, 255, 34), width=stroke)
    ring_draw.arc(ring_bbox, start=-90, end=180, fill=(16, 185, 129, 255), width=stroke)

    # Rounded endcaps on the emerald arc
    rx = (size - 2 * ring_margin - stroke) / 2
    rcx, rcy = size / 2, size / 2
    cap_r = stroke / 2
    # Start cap (-90 deg = top)
    sx, sy = rcx, rcy - rx
    ring_draw.ellipse([sx - cap_r, sy - cap_r, sx + cap_r, sy + cap_r], fill=(16, 185, 129, 255))
    # End cap (180 deg = left)
    ex, ey = rcx - rx, rcy
    ring_draw.ellipse([ex - cap_r, ey - cap_r, ex + cap_r, ey + cap_r], fill=(16, 185, 129, 255))

    bg = Image.alpha_composite(bg, ring_layer)

    # Crisp Rupee glyph on separate RGBA layer
    glyph = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    g_draw = ImageDraw.Draw(glyph)
    s = size * (0.155 if maskable else 0.185)
    lw = max(8, int(size * 0.044))
    fg = (248, 250, 252, 255)

    x_left = rcx - s * 0.52
    x_right = rcx + s * 0.52
    y_top = rcy - s * 0.65
    y_mid = rcy - s * 0.20

    # Top & middle horizontal bars
    g_draw.line([(x_left, y_top), (x_right, y_top)], fill=fg, width=lw)
    g_draw.line([(x_left, y_mid), (x_right, y_mid)], fill=fg, width=lw)

    # Smooth curve from top-center around to mid-left
    arc_box = [x_left - s * 0.45, y_top, rcx + s * 0.25, rcy + s * 0.22]
    g_draw.arc(arc_box, start=-78, end=95, fill=fg, width=lw)

    # Diagonal leg starting right from the base of the curve
    leg_start = (x_left + s * 0.06, rcy + s * 0.16)
    leg_end = (rcx + s * 0.44, rcy + s * 0.78)
    g_draw.line([leg_start, leg_end], fill=fg, width=lw)
    # Round cap at leg start/end
    r_cap = lw / 2
    g_draw.ellipse([leg_start[0] - r_cap, leg_start[1] - r_cap, leg_start[0] + r_cap, leg_start[1] + r_cap], fill=fg)
    g_draw.ellipse([leg_end[0] - r_cap, leg_end[1] - r_cap, leg_end[0] + r_cap, leg_end[1] + r_cap], fill=fg)

    composed = Image.alpha_composite(bg, glyph)

    # Rounded square mask if non-maskable
    if not maskable:
        pad = int(size * 0.03)
        radius = int(size * 0.22)
        mask = Image.new("L", (size, size), 0)
        ImageDraw.Draw(mask).rounded_rectangle([pad, pad, size - pad, size - pad], radius=radius, fill=255)
        final_hi = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        final_hi.paste(composed, (0, 0), mask)
    else:
        final_hi = composed

    final_img = final_hi.resize((target_size, target_size), resample=Image.Resampling.LANCZOS)
    final_img.save(OUT_DIR / filename, format="PNG")


def create_badge_icon(target_size: int, filename: str) -> None:
    scale = 4
    size = target_size * scale
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    pad = int(size * 0.14)
    draw.ellipse([pad, pad, size - pad, size - pad], outline=(255, 255, 255, 255), width=max(8, size // 10))
    img.resize((target_size, target_size), resample=Image.Resampling.LANCZOS).save(OUT_DIR / filename, format="PNG")


if __name__ == "__main__":
    create_app_icon(192, "icon-192.png", maskable=False)
    create_app_icon(512, "icon-512.png", maskable=False)
    create_app_icon(512, "icon-maskable-512.png", maskable=True)
    create_app_icon(180, "apple-touch-icon.png", maskable=False)
    create_badge_icon(72, "badge-72.png")
    print("Regenerated crisp anti-aliased icons")
