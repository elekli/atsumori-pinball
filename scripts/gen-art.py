#!/usr/bin/env python3
"""Generate ukiyo-e portraits, playfield sprites, playfield backgrounds and textures via OpenRouter
(openai/gpt-image-2.5-sunburst).

Style consistency: every playfield image is sent with existing portraits / sprites as input_references.

Build-time only. The key never reaches the browser bundle.
Key: OPENROUTER_TOKEN from ~/.claude/.env.local (or env).

Usage: python3 -I scripts/gen-art.py [id ...]   (default: all missing)
"""
import base64, json, os, re, subprocess, sys, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "portraits"
SPRITE_OUT = ROOT / "public" / "sprites"
ART_OUT = ROOT / "public" / "art"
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
    # 抉擇靶與倒靶、管絃燈
    "spare": "An open hand of an armoured samurai reaching down to help, with a white Genji banner behind, on pale indigo ground.",
    "slay": "A raised samurai tachi blade with a drop of light on its edge, stern and cold, on deep vermilion ground.",
    "nige": "A black horse galloping away to the right under a crescent moon, seen from behind, on deep night-indigo ground.",
    "batsu": "A long sword in its scabbard laid flat on a straw mat in submission, on dark ochre ground.",
    "fan": "A folded-open war fan (gunsen) with a red rising sun disc on gold, held up beckoning, on deep sea-blue ground.",
    "sho": "A Japanese sho mouth organ (bundle of bamboo pipes in a cup), front view, on pale green ground.",
    "hichiriki": "A short Japanese hichiriki double-reed pipe with lacquer bindings, diagonal, on vermilion ground.",
    "ryuteki": "A Japanese ryuteki dragon flute with black lacquer bindings and a small dragon-head end, diagonal, on indigo ground.",
}

ART_STYLE = (
    "Edo-period ukiyo-e woodblock landscape print in the manner of Hiroshige and Hokusai, same hand and palette as the "
    "reference images: sumi key-block outlines, flat colour areas, bokashi gradients, visible washi fibre. "
    "Bird's-eye view looking almost straight down onto the ground: NO horizon line and NO sky unless the prompt asks "
    "for sky. It is the painted background of a pinball playfield, so: NO people, NO animals in the foreground, NO text, NO letters, "
    "NO seals, NO signatures, NO border or frame. Keep large calm areas of flat colour and low contrast through the middle "
    "so that game parts placed on top stay readable; put detail toward the edges."
)

# 檯面底圖：2:3（約 52×78 cm），每個區塊上下兩張；接縫是金色すやり霞
BACKGROUNDS = {
    "a-low": (
        "Suma beach at dawn seen from slightly above. Bottom two thirds: pale sand dunes with faint wind ripples, a few "
        "gnarled black pines leaning in from the left edge and a small one at the right edge. Top third: gentle "
        "shallow surf with lines of white foam running horizontally. The very top edge dissolves into a horizontal band "
        "of pale golden mist (suyari-gasumi)."
    ),
    "a-high": (
        "The open Seto Inland Sea at dawn seen from slightly above: deep Prussian-blue sea filled with a regular, quiet "
        "pattern of stylized seigaiha waves, darker toward the top. Near the top a large vermilion rising sun half "
        "hidden by banded clouds, and on the horizon a few small Heike warships with red banners. The very bottom edge "
        "dissolves into a horizontal band of pale golden mist (suyari-gasumi)."
    ),
    "b": (
        "The waterline at Suma beach seen from slightly above, a duelling ground. Top fifth: indigo sea with curling "
        "white-foam wave crests. The rest: wet, smooth ochre sand, a large empty open area in the middle, faint circular "
        "ripples, two black pines at the left and right edges halfway up, scattered red maple leaves. Bottom edge: a band "
        "of pale vermilion-pink mist."
    ),
    "c-low": (
        "Night. The grey shore of the Sanzu river, the river of the dead, seen from slightly above. Deep night-indigo "
        "ground. Along the bottom edge, a long line of small orange Genji camp torches and faint white banners far away. "
        "The middle is dark, calm and empty with faint horizontal mist. A diagonal faint path of pale stepping stones "
        "goes from bottom-centre toward upper-left. The top edge dissolves into a horizontal band of dim gold mist."
    ),
    "c-high": (
        "Night sky above the river of the dead: deep indigo to black, a thin pale crescent moon at the upper left, long "
        "banded clouds lit faintly gold, a few stars. Below the clouds, calm black river water with faint "
        "horizontal ripples only (no whirlpool, no spiral). The bottom edge dissolves into a horizontal band of dim gold mist."
    ),
    "d-low": (
        "Winter. A snow-covered mountain approach seen from slightly above: soft white and pale blue-grey snow fields "
        "with gentle drifts, a blossoming red-plum branch reaching in from the right edge with pink flowers, a stone "
        "lantern half buried at the far left, falling snow. The top edge dissolves into a horizontal band of pale "
        "grey-blue mist."
    ),
    "d-high": (
        "Winter mountains above Kurodani temple in Kyoto: layered snowy blue-grey mountain ridges, dark cedar trees, "
        "falling snow, and along the very top the dark tiled roof of a Buddhist temple hall with snow on it and two "
        "vermilion pillars. The bottom edge dissolves into a horizontal band of pale grey-blue mist."
    ),
}

# 高台、機櫃、漩渦的貼圖
TEXTURES = {
    "deck-oki": ("2:3", "Top-down view of deep open sea: dense indigo seigaiha wave pattern with white crest lines, darker at the edges, no horizon."),
    "deck-yami": ("2:3", "Top-down view of a dark violet-black night mist with faint gold cloud bands, very quiet, no horizon."),
    "deck-sanmon": ("2:3", "Top-down view of an old temple courtyard: worn grey stone paving with snow in the joints, a vermilion threshold beam at the top."),
    "cabinet": ("1:1", "Seamless tileable texture, flat top-down: black urushi lacquer with fine wood grain showing through and scattered gold maki-e cloud motifs. Perfectly repeating edges."),
    "uzu": ("1:1", "Top-down view of the Naruto whirlpool: a single large spiral whirlpool filling the square, indigo water with white foam spiral arms converging to a dark centre. Circular composition, corners plain dark indigo."),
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


def ref(path: Path) -> dict:
    """input_references 用：webp 轉成 png data URL"""
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        png = Path(d) / "ref.png"
        subprocess.run(["dwebp", "-quiet", str(path), "-o", str(png)], check=True)
        data = base64.b64encode(png.read_bytes()).decode()
    return {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{data}"}}


def spec(pid: str) -> tuple[str, str, Path, str, list[Path]]:
    """(prompt, aspect, out dir, resize width, reference images)"""
    if pid in PORTRAITS:
        return f"{PORTRAITS[pid]}\n\nStyle: {STYLE}", "2:3", OUT, "768", []
    if pid in SPRITES:
        refs = [SPRITE_OUT / f"{r}.webp" for r in ("wave", "moon", "bell") if r != pid]
        return f"{SPRITES[pid]}\n\nStyle: {SPRITE_STYLE}", "1:1", SPRITE_OUT, "256", [p for p in refs if p.exists()]
    refs = [OUT / "atsumori.webp", OUT / "flee.webp", OUT / "rensho.webp"]
    if pid in BACKGROUNDS:
        return f"{BACKGROUNDS[pid]}\n\nStyle: {ART_STYLE}", "2:3", ART_OUT, "1024", refs
    aspect, prompt = TEXTURES[pid]
    return f"{prompt}\n\nStyle: {ART_STYLE}", aspect, ART_OUT, "512" if aspect == "1:1" else "640", refs


ALL = {**PORTRAITS, **SPRITES, **BACKGROUNDS, **TEXTURES}


def generate(pid: str, key: str) -> None:
    prompt, aspect, out, size, refs = spec(pid)
    body = {"model": MODEL, "prompt": prompt, "n": 1, "aspect_ratio": aspect}
    if refs:
        body["input_references"] = [ref(p) for p in refs]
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
        return
    except Exception as e:  # timeout etc.
        print(f"[{pid}] failed: {e!r}", file=sys.stderr)
        return
    png = out / f"{pid}.png"
    png.write_bytes(base64.b64decode(data["data"][0]["b64_json"]))
    webp = out / f"{pid}.webp"
    # 檯面底圖大又多（一次全部載入），壓低一點品質；sprite 與立繪維持 86
    q = "74" if out == ART_OUT else "86"
    subprocess.run(["cwebp", "-quiet", "-q", q, "-m", "6", "-resize", size, "0", str(png), "-o", str(webp)], check=True)
    png.unlink()
    cost = data.get("usage", {}).get("cost")
    print(f"[{pid}] ok -> {webp.name} cost={cost}")


def main() -> None:
    for d in (OUT, SPRITE_OUT, ART_OUT):
        d.mkdir(parents=True, exist_ok=True)
    ids = sys.argv[1:] or [p for p in ALL if not (spec(p)[2] / f"{p}.webp").exists()]
    unknown = [i for i in ids if i not in ALL]
    if unknown:
        sys.exit(f"unknown id: {unknown}")
    key = load_key()
    # 一張要一兩分鐘，平行送
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=2) as ex:
        list(ex.map(lambda pid: generate(pid, key), ids))


if __name__ == "__main__":
    main()
