#!/usr/bin/env python3
"""全身画像を art/ に保存する(手元のPCで実行するツール)。

  python tools/fetch_art.py --recent 300          # 最新300体
  python tools/fetch_art.py --ids 14466 14461     # 指定した図鑑No
  python tools/fetch_art.py --all --delay 1.5     # 全キャラ(数時間かかります)

・保存先: このファイルがある場所(tools/ の中なら1つ上=リポジトリ直下)の art/{図鑑No}.webp (高さ --height px に縮小して容量を抑える。GitHub Pages は 1GB まで)
・取得元は --template で指定(既定: padmdb)。{id} が図鑑Noに置き換わります
・中断しても、保存済みのものは飛ばして続きから再開します
・取得先サイトの利用規約と画像の権利は、実行する方が確認してください。1秒以上あけて取得します
"""
import argparse, io, json, re, sys, time, urllib.request, urllib.error
from pathlib import Path

RAW = "https://raw.githubusercontent.com/yoshihi41/pad-fusion-lab/main/data/monsters.js"

def base_dir():
    """リポジトリのルート(tools/ の1つ上)。どこにあっても、保存先は art/ と data/ をここに作る"""
    here = Path(__file__).resolve().parent
    return here.parent if here.name == "tools" else here

def load_ids(base):
    f = base / "data" / "monsters.js"
    if f.exists():
        s = f.read_text(encoding="utf-8")
    else:  # リポジトリの外で実行された場合は、GitHub から図鑑データを取得
        print("data/monsters.js が見つからないため GitHub から取得します")
        with urllib.request.urlopen(RAW, timeout=60) as r:
            s = r.read().decode("utf-8")
    rows = json.loads(s[s.index("["):s.rindex("]") + 1])
    return sorted({r[0] for r in rows})

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--template", default="https://padmdb.rainbowsite.net/monsterImage4tc.cgi/{id}")
    ap.add_argument("--ids", type=int, nargs="*")
    ap.add_argument("--recent", type=int)
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--height", type=int, default=420)
    ap.add_argument("--delay", type=float, default=1.2)
    a = ap.parse_args()
    from PIL import Image
    base = base_dir()
    ids = load_ids(base)
    if a.ids: ids = a.ids
    elif a.recent: ids = ids[-a.recent:]
    elif not a.all: ap.error("--ids / --recent / --all のどれかを指定してください")
    out = base / "art"; out.mkdir(exist_ok=True)
    print("保存先:", out)
    ok = ng = 0
    for n, i in enumerate(ids, 1):
        dst = out / f"{i}.webp"
        if dst.exists(): continue
        url = a.template.replace("{id}", str(i)).replace("{id5}", str(i).zfill(5))
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "pad-fusion-lab art fetcher (personal use)"})
            with urllib.request.urlopen(req, timeout=30) as r:
                im = Image.open(io.BytesIO(r.read())); im.load()
            if im.height > a.height:
                im = im.resize((round(im.width * a.height / im.height), a.height), Image.LANCZOS)
            im.save(dst, "WEBP", quality=82, method=6)
            ok += 1
        except Exception as e:
            ng += 1; print("skip", i, str(e)[:60], file=sys.stderr)
        if n % 25 == 0: print(f"{n}/{len(ids)} ok={ok} ng={ng}", flush=True)
        time.sleep(a.delay)
    print("done ok=%d ng=%d" % (ok, ng))
    # アプリが参照する保存済みID一覧
    have = sorted(int(p.stem) for p in out.glob("*.webp") if p.stem.isdigit())
    (base / "data").mkdir(exist_ok=True)
    (base / "data" / "art_ids.js").write_text("window.PAD_ART_IDS=" + json.dumps(have) + ";\n", encoding="utf-8")

main()
