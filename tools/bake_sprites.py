"""
Bakes the LPC paper-doll sprites used by the app.

Usage:
  git clone --depth 1 --filter=blob:none --sparse \
      https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator lpc
  python tools/bake_sprites.py path/to/lpc

For every piece below it resolves the LPC sheet definition, sparse-checks-out
only the PNGs needed, keeps just the right-facing row of each animation, and
writes them to public/sprites plus a manifest (src/sprites/manifest.json),
the recolor palettes (src/sprites/palettes.json) and CREDITS-SPRITES.md.
Colours are applied at runtime by palette swapping, so only base sheets ship.
"""
import json
import os
import subprocess
import sys

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_IMG = os.path.join(ROOT, "public", "sprites")
OUT_SRC = os.path.join(ROOT, "src", "sprites")

ANIMS = ["walk", "slash", "thrust", "spellcast", "hurt"]
CUSTOM = {  # LPC custom_animation -> our animation
    "slash_oversize": "slash", "slash_128": "slash",
    "thrust_oversize": "thrust", "walk_128": "walk",
}
BODY_TYPES = ["male", "female"]

# id: (sheet definition file name, variant or None, material, base palette)
PIECES = {
    # ---- appearance
    "body":      ("body", None, "body", "light"),
    "head_male": ("heads_human_male", None, "body", "light"),
    "head_female": ("heads_human_female", None, "body", "light"),
    "hair_bob": ("hair_bob", None, "hair", "orange"),
    "hair_ponytail": ("hair_ponytail", None, "hair", "orange"),
    "hair_buzzcut": ("hair_buzzcut", None, "hair", "orange"),
    "hair_messy": ("hair_messy1", None, "hair", "orange"),
    "hair_spiked": ("hair_spiked", None, "hair", "orange"),
    "hair_long": ("hair_long", None, "hair", "orange"),
    "hair_pixie": ("hair_pixie", None, "hair", "orange"),
    "hair_plain": ("hair_plain", None, "hair", "orange"),
    # ---- body armour / clothes
    "torso_shirt": ("torso_clothes_longsleeve", None, "cloth", "white"),
    "torso_leather": ("torso_armour_leather", None, "cloth", "leather"),
    "torso_chain": ("torso_chainmail", None, "metal", "steel"),
    "torso_plate": ("torso_armour_plate", None, "metal", "steel"),
    "legs_pants": ("legs_pants", None, "cloth", "white"),
    "legs_plate": ("legs_armour", None, "metal", "steel"),
    "feet_shoes": ("feet_shoes_basic", None, "cloth", "white"),
    "feet_boots": ("feet_boots_basic", None, "cloth", "white"),
    "feet_plate": ("feet_armour", None, "metal", "steel"),
    # ---- headgear
    "hat_hood": ("hat_hood_cloth", None, "cloth", "white"),
    "hat_bandana": ("hat_bandana", None, "cloth", "white"),
    "hat_barbuta": ("hat_helmet_barbuta", None, "metal", "steel"),
    "hat_greathelm": ("hat_helmet_greathelm", None, "metal", "steel"),
    "hat_wizard": ("hat_magic_wizard", "base_teal", None, None),
    "hat_crown": ("hat_formal_crown", "crown_gold", None, None),
    # ---- weapons & shields
    "wpn_dagger": ("weapon_sword_dagger", "dagger", None, None),
    "wpn_spear": ("weapon_polearm_spear", "iron", None, None),
    "wpn_staff": ("weapon_magic_simple", "simple", None, None),
    "wpn_longsword": ("weapon_sword_longsword", "longsword", None, None),
    "wpn_mace": ("weapon_blunt_mace", "mace", None, None),
    "shield_round_brown": ("shield_round", "brown", None, None),
    "shield_round_silver": ("shield_round", "silver", None, None),
    "shield_round_gold": ("shield_round", "gold", None, None),
    "shield_spartan": ("shield_spartan", "spartan", None, None),
}


def main(lpc):
    defs = {}
    for dp, _, fs in os.walk(os.path.join(lpc, "sheet_definitions")):
        for f in fs:
            if f.endswith(".json") and not f.startswith("meta_"):
                defs[f[:-5]] = os.path.join(dp, f)
    tree = set(
        subprocess.run(["git", "-C", lpc, "ls-tree", "-r", "--name-only", "HEAD", "spritesheets"],
                       capture_output=True, text=True, check=True).stdout.split("\n")
    )

    plan = {}  # piece -> bodytype -> anim -> [(lpc file, z)]
    credits = []
    for pid, (dname, variant, _mat, _base) in PIECES.items():
        d = json.load(open(defs[dname], encoding="utf8"))
        credits.extend(d.get("credits", []))
        plan[pid] = {}
        for bt in BODY_TYPES:
            plan[pid][bt] = {a: [] for a in ANIMS}
            for key, layer in sorted(((k, v) for k, v in d.items() if k.startswith("layer_"))):
                base = layer.get(bt)
                if not base:
                    continue
                custom = layer.get("custom_animation")
                targets = [CUSTOM[custom]] if custom in CUSTOM else ([] if custom else ANIMS)
                for anim in targets:
                    cands = (
                        [f"{base}{variant}.png"] if custom else
                        [f"{base}{anim}.png", f"{base}{anim}/{variant}.png"]
                    )
                    for c in cands:
                        if "spritesheets/" + c in tree:
                            plan[pid][bt][anim].append((c, layer["zPos"]))
                            break

    files = sorted({f for p in plan.values() for b in p.values() for a in b.values() for f, _ in a})
    # The clone must be in non-cone mode (`git sparse-checkout set --no-cone ...`).
    subprocess.run(["git", "-C", lpc, "sparse-checkout", "add", "--stdin"],
                   input="\n".join("/spritesheets/" + f for f in files), text=True, check=True)

    manifest = {}
    written = {}
    for pid, bts in plan.items():
        _, _, mat, base = PIECES[pid]
        manifest[pid] = {"material": mat, "base": base, "layers": {}}
        for bt, anims in bts.items():
            manifest[pid]["layers"][bt] = {}
            for anim, layers in anims.items():
                out = []
                for f, z in layers:
                    if f not in written:
                        img = Image.open(os.path.join(lpc, "spritesheets", f)).convert("RGBA")
                        rows = 1 if anim == "hurt" else 4
                        size = img.height // rows
                        row = 0 if rows == 1 else 3  # 3 = facing right
                        crop = img.crop((0, row * size, img.width, (row + 1) * size))
                        rel = f.replace("/", "_")
                        crop.save(os.path.join(OUT_IMG, rel), optimize=True)
                        written[f] = {"src": "sprites/" + rel, "size": size, "frames": img.width // size}
                    out.append({**written[f], "z": z})
                manifest[pid]["layers"][bt][anim] = out

    pal = {}
    for mat in ["body", "hair", "cloth", "metal", "eye"]:
        pal[mat] = json.load(open(os.path.join(lpc, "palette_definitions", mat, f"{mat}_ulpc.json")))
    json.dump(manifest, open(os.path.join(OUT_SRC, "manifest.json"), "w"), indent=1)
    json.dump(pal, open(os.path.join(OUT_SRC, "palettes.json"), "w"), indent=1)

    seen = set()
    lines = [
        "# Sprite credits",
        "",
        "Character sprites come from the Universal LPC Spritesheet Character Generator",
        "(https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator).",
        "They are used under the licenses listed per file (CC-BY-SA 3.0 / GPL 3.0 / OGA-BY 3.0 / CC0).",
        "",
    ]
    for c in credits:
        key = c.get("file")
        if key in seen:
            continue
        seen.add(key)
        lines.append(f"- **{key}**: {', '.join(c.get('authors', []))}. "
                     f"Licenses: {', '.join(c.get('licenses', []))}. "
                     f"{' '.join(c.get('urls', []))}")
    open(os.path.join(ROOT, "CREDITS-SPRITES.md"), "w", encoding="utf8").write("\n".join(lines) + "\n")
    print(f"pieces={len(manifest)} images={len(written)}")
    for pid, v in manifest.items():
        miss = [a for a in ANIMS if not v["layers"]["male"][a]]
        if miss:
            print(f"  {pid}: no {','.join(miss)}")


if __name__ == "__main__":
    os.makedirs(OUT_IMG, exist_ok=True)
    os.makedirs(OUT_SRC, exist_ok=True)
    main(sys.argv[1])
