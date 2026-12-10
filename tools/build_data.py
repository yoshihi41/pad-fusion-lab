#!/usr/bin/env python3
"""パズドラ キャラ合成ラボ: データ生成スクリプト

公開されているパズドラのモンスター/スキルJSON(Mapaler/PADDashFormation)から、
ブラウザ向けの軽量データ(data/monsters.js, data/meta.js)を生成する。
標準ライブラリのみで動作する。

使い方:  python tools/build_data.py
"""
import collections
import json
import os
import re
import statistics
import sys
import urllib.request

BASE = "https://raw.githubusercontent.com/Mapaler/PADDashFormation/master/monsters-info/"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
RECENT_N = 700  # 「現在の環境」とみなす直近キャラ数


def fetch(name):
    req = urllib.request.Request(BASE + name, headers={"User-Agent": "pad-fusion-lab"})
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.loads(r.read().decode("utf-8"))


def clean(text):
    text = re.sub(r"\^[a-z0-9]+\^", "", text or "")
    text = text.replace("^p", "").replace("\n", "")
    return text


ACTIVE_BITS = [
    r"上限値",  # 0 ダメージ上限
    r"軽減",  # 1 軽減
    r"変化",  # 2 ドロップ変換
    r"溜まる|溜め",  # 3 スキル溜め
    r"盤面が\d×\d",  # 4 盤面変更
    r"攻撃力が[\d.]+倍",  # 5 攻撃倍率
    r"バインド|覚醒無効|消せない|雲|お邪魔|状態異常",  # 6 状態回復
    r"に攻撃力[×x]|属性攻撃",  # 7 攻撃
    r"HP.{0,6}回復",  # 8 回復
    r"HPが.{0,6}減少|HPが1になる",  # 9 HPコスト
    r"強化",  # 10 ドロップ強化
    r"落ちコン",  # 11 落ちコンなし
    r"操作時間",  # 12 操作時間
    r"ロック",  # 13 ロック
    r"貫通",  # 14 無効貫通
    r"入れ替え",  # 15 シャッフル
]
LEADER_BITS = [
    r"軽減|半減|激減",  # 0
    r"固定",  # 1
    r"コンボ加算",  # 2
    r"つなげて消|個以上|縦消し|横消し|L字|十字|正方形",  # 3
    r"同時攻撃|色以上",  # 4
    r"盤面|7×6|6×5|5×4",  # 5
    r"HPが[\d.]+倍",  # 6
    r"回復力が[\d.]+倍",  # 7
    r"2体攻撃",  # 8
    r"縦消し|横消し|L字|十字",  # 9
    r"\d+コンボ",  # 10
]


def mask(text, bits):
    m = 0
    for i, pat in enumerate(bits):
        if re.search(pat, text):
            m |= 1 << i
    return m


def top_counts(counter, n):
    total = sum(counter.values()) or 1
    return [[k, round(v / total, 4)] for k, v in counter.most_common(n)]


def main():
    print("downloading monsters ...", flush=True)
    mons = fetch("mon_ja.json")
    print("downloading skills ...", flush=True)
    skills = {s["id"]: s for s in fetch("skill_ja.json")}

    alive = [m for m in mons if m.get("enabled") and not m.get("isEmpty")]
    rows = []
    for m in alive:
        attrs = [a for a in m["attrs"] if 0 <= a <= 4][:3] or [0]
        types = [t for t in m["types"] if t >= 0][:3] or [0]
        while len(attrs) < 3:
            attrs.append(-1)
        while len(types) < 3:
            types.append(-1)
        a = skills.get(m["activeSkillId"])
        l = skills.get(m["leaderSkillId"])
        am = mask(clean(a["description"]), ACTIVE_BITS) if a else 0
        lm = mask(clean(l["description"]), LEADER_BITS) if l else 0
        flags = (1 if m["isUltEvo"] else 0) | (2 if m.get("collabId") else 0)
        rows.append([
            m["id"], m["name"], "|".join(m.get("altName") or []),
            attrs[0], attrs[1], attrs[2], types[0], types[1], types[2],
            m["rarity"], m["cost"], m["hp"]["max"], m["atk"]["max"], m["rcv"]["max"],
            m["evoRootId"], flags, am, lm,
            m["awakenings"], m["superAwakenings"],
        ])

    # ---- 現環境メタ情報 ----
    pool = [m for m in alive if m["rarity"] >= 7]
    pool.sort(key=lambda m: m["id"])
    recent = pool[-RECENT_N:]
    finals = [m for m in recent if m["rarity"] >= 8 and len(m["awakenings"]) >= 8]
    print("recent:", len(recent), "finals:", len(finals))

    awk = collections.Counter(a for m in finals for a in set(m["awakenings"]))
    sup = collections.Counter(a for m in finals for a in set(m["superAwakenings"]))
    sup_n = collections.Counter(min(len(m["superAwakenings"]), 6) for m in finals)
    awk_total = len(finals) or 1

    caps = collections.Counter()
    cds = collections.Counter()
    evolving = 0
    for m in finals:
        a = skills.get(m["activeSkillId"])
        if not a:
            continue
        d = clean(a["description"])
        for num, unit in re.findall(r"上限値が(\d+)(億|兆)", d):
            caps[int(num) * (10000 if unit == "兆" else 1)] += 1
        if a["type"] == 232:
            evolving += 1
        elif a["maxLevel"]:
            cds[(a["initialCooldown"], a["initialCooldown"] - a["maxLevel"] + 1)] += 1

    atk_mult, fixed, reduce_p, hp_mult, combos = (collections.Counter() for _ in range(5))
    for m in finals:
        l = skills.get(m["leaderSkillId"])
        if not l:
            continue
        d = clean(l["description"])
        for v in re.findall(r"攻撃力が(\d+)倍", d):
            atk_mult[int(v)] += 1
        for v in re.findall(r"固定(\d+)万", d):
            fixed[int(v)] += 1
        for v in re.findall(r"(\d+)％軽減", d):
            reduce_p[int(v)] += 1
        if "半減" in d:
            reduce_p[50] += 1
        for v in re.findall(r"HPが([\d.]+)倍", d):
            hp_mult[float(v)] += 1
        for v in re.findall(r"(\d+)コンボ加算", d):
            combos[int(v)] += 1

    # 進化の有無(同じ進化ルートに属する形態の数)
    chain = collections.Counter(m["evoRootId"] for m in alive if m["rarity"] >= 6 and m["id"] >= pool[-RECENT_N]["id"])
    roots = [r for r, n in chain.items()]
    multi = sum(1 for r in roots if chain[r] >= 2)
    evo_share = round(multi / len(roots), 3) if roots else 0.5

    def med(key):
        vals = [m[key]["max"] for m in finals]
        return int(statistics.median(vals)) if vals else 0

    meta = {
        "generatedAt": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).strftime("%Y-%m-%d"),
        "total": len(rows),
        "latestId": max(m["id"] for m in alive),
        "recentCount": len(finals),
        "awakeningFreq": {str(k): round(v / awk_total, 4) for k, v in awk.most_common(60)},
        "superFreq": {str(k): round(v / awk_total, 4) for k, v in sup.most_common(40)},
        "superCount": top_counts(sup_n, 6),
        "caps": top_counts(caps, 12),
        "cooldowns": top_counts(cds, 14),
        "atkMult": top_counts(atk_mult, 14),
        "fixedDmg": top_counts(fixed, 10),
        "reduce": top_counts(reduce_p, 8),
        "hpMult": top_counts(hp_mult, 6),
        "comboAdd": top_counts(combos, 6),
        "evoShare": evo_share,
        "evolvingSkillShare": round(evolving / awk_total, 4),
        "median": {"hp": med("hp"), "atk": med("atk"), "rcv": med("rcv")},
    }

    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "monsters.js"), "w", encoding="utf-8") as f:
        f.write("window.PAD_MONS=")
        json.dump(rows, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    with open(os.path.join(OUT, "meta.js"), "w", encoding="utf-8") as f:
        f.write("window.PAD_META=")
        json.dump(meta, f, ensure_ascii=False, separators=(",", ":"))
        f.write(";\n")
    size = os.path.getsize(os.path.join(OUT, "monsters.js")) / 1e6
    print(f"done: {len(rows)} monsters, monsters.js={size:.2f}MB, latestId={meta['latestId']}")


if __name__ == "__main__":
    sys.exit(main())
