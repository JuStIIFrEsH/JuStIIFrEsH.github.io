"""Copy only the public player files into the finished GitHub Pages artifact.

To publish updated bytes, push to Games-Public main and run publish-site.yml on
this repository's main branch. New public paths need review in this list first.
"""
from pathlib import Path
import json
import re
import shutil

SOURCE = Path("game-source").resolve(strict=True)
OUTPUT = Path("published").resolve()

# Do not recursively copy a private repository or run its scripts during a build.
FILES = {
    ("Bloomwild", "games/Bloomwild"): """
        Cinzel-LICENSE.txt FontLicenses.txt bloom.svg build.json cinzel.woff2
        index.html saves.mjs start.mjs theme.mp3 title-screen-1102.jpg unity.js
        windows.json wood.css wood.mp4 wood.webp wordmark.svg
        cinder.mp4 cinder.webp frost.mp4 frost.webp starveil.mp4 starveil.webp
    """,
    ("assets", "assets"): "bloomwild-title.webp bloomwild.webp walking-rain.webp",
    ("SaltWorn", "games/SaltWorn"): """
        THIRD_PARTY_NOTICES.txt delivery.mjs dusk.mp3 full-engine.js harbor.png
        index.apple-touch-icon.png index.audio.position.worklet.js index.audio.worklet.js
        index.html index.icon.png index.js index.wasm music.mjs offline.js phone.json
        phone.mjs player.css player.mjs saves.mjs title.png windows/SaltWornSetup.msi
        windows/stable.json
    """,
    ("WalkingRain", "games/TheWalkingRain"): """
        Cinzel-LICENSE.txt account.mjs admin.mjs carrier.webp cinzel.woff2
        index.html tines.svg title.css title.js unwritten.mp3 viewer-windows-x64.txt
    """,
}


def check(ok, message):
    if not ok:
        raise SystemExit(message)


def assemble():
    # Jekyll runs in Docker. Assemble a runner-owned copy without elevated writes.
    shutil.copytree("_site", OUTPUT, copy_function=shutil.copyfile)
    for (src, dest), names in FILES.items():
        copied = 0
        for name in names.split():
            source, target = SOURCE / src / name, OUTPUT / dest / name
            if (src, name) == ("WalkingRain", "viewer-windows-x64.txt") and not source.exists():
                continue  # Retired when the replacement Windows launcher goes live.
            check(source.is_file() and source.stat().st_size > 0
                  and source.resolve() == source and source.is_relative_to(SOURCE),
                  f"Missing or redirected source: {src}/{name}")
            check(target.resolve() == target and target.is_relative_to(OUTPUT),
                  f"Unsafe output: {dest}/{name}")
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
            check(target.read_bytes() == source.read_bytes(), f"Failed copy: {dest}/{name}")
            copied += 1
        print(f"Verified {copied} files for /{dest}/")

    for name in ("index.html", "Games/index.html", "games/index.html", "games/downloads/index.html",
                 "games/downloads/cloud.mjs", "games/MMXR/index.html", "games/TheSecondGrave/index.html",
                 "Games/MMX:R/index.html"):
        check((OUTPUT / name).is_file(), f"Missing shared page or route: {name}")
    for name in ("README.md", ".git", ".github", "game-source", "games/SaltWorn/.gitignore"):
        check(not (OUTPUT / name).exists(), f"Unexpected site content: {name}")

    game = OUTPUT / "games/Bloomwild"
    web = json.loads((game / "build.json").read_text())
    win = json.loads((game / "windows.json").read_text())
    check(set(web) == {"dataUrl", "codeUrl", "frameworkUrl"}, "Incomplete WebGL manifest")
    for file in [*web.values(), win]:
        check(re.fullmatch("[a-f0-9]{64}", file["hash"]) and file["size"] > 0,
              "Invalid Bloomwild release manifest")
    print("Bloomwild Windows", win["version"])


if __name__ == "__main__":
    assemble()
