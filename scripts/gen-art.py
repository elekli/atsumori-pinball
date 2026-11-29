#!/usr/bin/env python3
"""Generate ukiyo-e portraits and playfield sprites via OpenRouter (openai/gpt-image-2.5-sunburst).

Build-time only. The key never reaches the browser bundle.
Key: OPENROUTER_TOKEN from ~/.claude/.env.local (or env).

Usage: python3 -I scripts/gen-art.py [id ...]   (default: all missing)
"""
import base64, json, os, re, subprocess, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "portraits"
SPRITE_OUT = ROOT / "public" / "sprites"
MODEL = "openai/gpt-image-2.5-sunburst"

STYLE = (
    "Authentic Edo-period ukiyo-e woodblock print, musha-e warrior print genre. "
    "Bold sumi-ink key-block outlines, flat areas of color, subtle bokashi gradients, "
    "visible washi paper fibre and slight registration offset. Limited palette: "
    "Prussian blue / indigo, vermilion, ochre, pale pink, soft green, black. "
    "Vertical portrait composition, single figure dominant, dramatic kabuki-like pose. "
    "Absolutely no text, no letters, no signatures, no seals, no cartouches, no watermark."
)

PORTRAITS = {
    "atsumori": (
        "Taira no Atsumori, a beautiful noble youth of about sixteen, at Suma beach in 1184. "
        "His helmet has just been pulled off: long black hair loosened, face lightly powdered "
        "with court makeup, delicate eyebrows, calm resigned expression looking up. He wears "
        "a brocade hitatare under armour laced in moegi green gradient, a gilded tachi. "
        "Behind him curling stylized waves of Suma and distant Heike ships with red banners "
        "fleeing on the sea, dawn sky with bokashi."
    ),
    "allies": (
        "Kumagai Naozane, a stern middle-aged Genji samurai with a short beard, armour laced in "
        "red leather, standing over the kneeling young noble Atsumori on the beach, sword "
        "lowered, turning his head back in anguish. In the background on the dunes a troop of "
        "about fifty mounted Genji warriors with white banners gallops toward them. "
        "Pine trees of Suma, crashing indigo waves."
    ),
    "flute": (
        "Kumagai Naozane kneeling alone on the shore at dusk, head bowed, tears on his face, "
        "holding in both hands a slender bamboo flute in a brocade bag. Discarded helmet beside "
        "him, his sword sheathed. No blood, no gore, nothing graphic. Melancholy mood, falling "
        "plum petals, receding Heike ships with red banners on the horizon."
    ),
    "rensho": (
        "Kumagai Naozane after renouncing the world as the Buddhist monk Rensho: shaved head, "
        "plain black monk robes, holding prayer beads, standing under a temple gate in Kyoto in "
        "light snow, serene but sorrowful face, a bamboo flute tucked into his sash. "
        "Temple roofs and a bare plum tree, soft grey-blue sky."
    ),
    "flee": (
        "Kumagai Naozane in red-laced armour riding a black horse at night, leaving the Genji camp. "
        "Horse and rider are seen in three-quarter REAR view, galloping away from the viewer up a "
        "mountain path into the dark pine forest of Suma toward the right edge. The distant Genji "
        "torches and white banners are small, behind him at the lower left. His body faces forward, "
        "the direction he rides, but his head and shoulders twist back over his left shoulder so his "
        "face looks back down at the torches and banners he is abandoning: a last look back. "
        "Crescent moon, wind-blown sleeves, lonely, resolved expression."
    ),
    "punish": (
        "Kumagai Naozane without helmet kneeling on a straw mat before a seated stern Genji general "
        "inside a camp curtain (maku) with white banners, his long sword laid down before him in "
        "submission, head bowed but calm and unrepentant. Other samurai watching coldly."
    ),
    "hide": (
        "Kumagai Naozane standing at the waterline at dusk, pointing out to the sea where a helmet "
        "floats in the indigo waves, speaking to mounted Genji comrades behind him; his face shows a "
        "forced composure hiding guilt. A bamboo flute half-hidden in his sleeve. Red sunset, ships far away."
    ),
}


SPRITE_STYLE = (
    "Single circular medallion emblem (maru-mon) in Edo-period ukiyo-e woodblock style, used as the cap of a "
    "pinball bumper / playfield insert. The motif fills a perfect circle centred in a square frame, bold sumi-ink "
    "outlines, flat saturated colours, a thin gold rim around the circle. Plain flat dark background outside the circle. "
    "Seen straight from above, no perspective, no shadow. Iconic and readable at small size. "
    "Absolutely no text, no letters, no kanji, no signatures, no seals, no watermark."
)

SPRITES = {
    "wave": "A curling indigo great wave with white foam claws, on a pale washi ground.",
    "surf": "Two clashing vermilion-and-indigo breakers meeting in a burst of white spray, on ochre ground.",
    "moon": "A pale crescent moon partly veiled by banded grey clouds, on deep indigo night ground.",
    "bell": "A bronze Buddhist temple bell (bonsho) hanging from a beam, green patina, on vermilion ground.",
    "kumi": "Two crossed samurai tachi swords over stylized waves, gold hilts, on vermilion ground.",
    "sink": "A samurai kabuto helmet sinking into dark indigo waves at dusk, only its top visible, on deep red ground.",
    "tera": "A small Buddhist temple gate with curved tiled roof among pine branches, light snow, on pale grey ground.",
    "ao": "Three young blue-green bamboo stalks with leaves, on pale ochre ground.",
    "ha": "A single fresh green summer leaf with clear veins, on pale cream ground.",
    "fue": "A slender bamboo transverse flute with a red silk tassel lying diagonally, on deep indigo ground.",
}


def load_key() -> str:
    k = os.environ.get("OPENROUTER_TOKEN")
    if k:
        return k
    env = Path.home() / ".claude" / ".env.local"
    for line in env.read_text().splitlines():
        m = re.match(r"\s*(?:export\s+)?OPENROUTER_TOKEN\s*=\s*(.*)", line)
        if m:
            return m.group(1).strip().strip('"').strip("'")
    sys.exit("OPENROUTER_TOKEN not found")


def generate(pid: str, key: str) -> None:
    sprite = pid in SPRITES
    out = SPRITE_OUT if sprite else OUT
    body = {
        "model": MODEL,
        "prompt": f"{SPRITES[pid]}\n\nStyle: {SPRITE_STYLE}" if sprite else f"{PORTRAITS[pid]}\n\nStyle: {STYLE}",
        "n": 1,
        "aspect_ratio": "1:1" if sprite else "2:3",
    }
    req = urllib.request.Request(
        "https://openrouter.ai/api/v1/images",
        data=json.dumps(body).encode(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=600) as r:
            data = json.loads(r.read(), strict=False)
    except urllib.error.HTTPError as e:
        print(f"[{pid}] HTTP {e.code}: {e.read()[:400]!r}", file=sys.stderr)
        raise SystemExit(1)
    png = out / f"{pid}.png"
    png.write_bytes(base64.b64decode(data["data"][0]["b64_json"]))
    webp = out / f"{pid}.webp"
    size = "256" if sprite else "768"
    subprocess.run(["cwebp", "-quiet", "-q", "86", "-resize", size, "0", str(png), "-o", str(webp)], check=True)
    png.unlink()
    cost = data.get("usage", {}).get("cost")
    print(f"[{pid}] ok -> {webp.name} cost={cost}")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    SPRITE_OUT.mkdir(parents=True, exist_ok=True)
    ids = sys.argv[1:] or [p for p in PORTRAITS if not (OUT / f"{p}.webp").exists()] + [
        p for p in SPRITES if not (SPRITE_OUT / f"{p}.webp").exists()
    ]
    unknown = [i for i in ids if i not in PORTRAITS and i not in SPRITES]
    if unknown:
        sys.exit(f"unknown id: {unknown}")
    key = load_key()
    for pid in ids:
        generate(pid, key)


if __name__ == "__main__":
    main()
