#!/usr/bin/env python3
"""パズドラ キャラ合成ラボ: データ生成スクリプト (v2)

公開されているパズドラのモンスター/スキルJSON(Mapaler/PADDashFormation)から、
ブラウザ向けの軽量データを生成する。標準ライブラリのみで動作する。

  data/monsters.js  全キャラの一覧 (図鑑用)
  data/env.js       「現在の環境」= 直近の実在キャラ(テンプレート)の
                    スキル/リーダースキル/覚醒/超覚醒/ステータス/進化情報
  data/meta.js      更新日などのメタ情報

使い方:  python tools/build_data.py
"""
import datetime
import json
import os
import re
import sys
import urllib.request

BASE = "https://raw.githubusercontent.com/Mapaler/PADDashFormation/master/monsters-info/"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
TEMPLATE_N = 280          # 「現環境」とみなす直近キャラ(進化ルート単位)の数
MATERIAL_TYPES = {0, 12, 14, 15}
WEAPON_AWOKEN = set(range(83, 96)) | {138}   # アシスト専用(武器)覚醒


def fetch(name):
    req = urllib.request.Request(BASE + name, headers={"User-Agent": "pad-fusion-lab"})
    with urllib.request.urlopen(req, timeout=180) as r:
        return json.loads(r.read().decode("utf-8"))


def clean(text):
    text = re.sub(r"\^[a-z0-9]+\^", "", text or "")
    return text.replace("^p", "").replace("\n", "")


ACTIVE_BITS = [
    r"上限値", r"軽減", r"変化", r"溜まる|溜め", r"盤面が\d×\d", r"攻撃力が[\d.]+倍",
    r"バインド|覚醒無効|消せない|雲|お邪魔|状態異常", r"に攻撃力[×x]|属性攻撃", r"HP.{0,6}回復",
    r"HPが.{0,6}減少|HPが1になる", r"強化", r"落ちコン", r"操作時間", r"ロック", r"貫通", r"入れ替え",
]
LEADER_BITS = [
    r"軽減|半減|激減", r"固定", r"コンボ加算", r"つなげて消|個以上|縦消し|横消し|L字|十字|正方形", r"同時攻撃|色以上",
    r"盤面|7×6|6×5|5×4", r"HPが[\d.]+倍", r"回復力が[\d.]+倍", r"2体攻撃", r"縦消し|横消し|L字|十字", r"\d+コンボ",
]


def mask(text, bits):
    m = 0
    for i, pat in enumerate(bits):
        if re.search(pat, text):
            m |= 1 << i
    return m


def skill_info(s):
    if not s:
        return None
    cd_max = s["initialCooldown"] or 0
    cd_min = max(1, cd_max - (s["maxLevel"] or 1) + 1) if cd_max else 0
    return {"n": s["name"], "d": clean(s["description"]), "c": [cd_max, cd_min]}


def main():
    print("downloading monsters ...", flush=True)
    mons = fetch("mon_ja.json")
    print("downloading skills ...", flush=True)
    skills = {s["id"]: s for s in fetch("skill_ja.json")}
    by_id = {m["id"]: m for m in mons}

    alive = [m for m in mons if m.get("enabled") and not m.get("isEmpty")]

    # ---------- 図鑑用 ----------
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
        # flags: 1=究極進化 2=コラボ 4=アシスト可能 8=武器(アシスト専用覚醒を持つ) 16=Lv110解放
        flags = (1 if m["isUltEvo"] else 0) | (2 if m.get("collabId") else 0) | (4 if m.get("canAssist") else 0)
        if any(x in WEAPON_AWOKEN for x in m["awakenings"]):
            flags |= 8
        if m.get("limitBreakIncr"):
            flags |= 16
        rows.append([
            m["id"], m["name"], "|".join(m.get("altName") or []),
            attrs[0], attrs[1], attrs[2], types[0], types[1], types[2],
            m["rarity"], m["cost"], m["hp"]["max"], m["atk"]["max"], m["rcv"]["max"],
            m["evoRootId"], flags, am, lm,
            m["awakenings"], m["superAwakenings"],
        ])

    # ---------- 現環境テンプレート ----------
    def eligible(m):
        if m["rarity"] < 8 or len(m["awakenings"]) < 8 or m["maxLevel"] < 99:
            return False
        if set(m["types"]) <= MATERIAL_TYPES:
            return False
        if any(x in WEAPON_AWOKEN for x in m["awakenings"]):
            return False
        a, l = skills.get(m["activeSkillId"]), skills.get(m["leaderSkillId"])
        if not (a and l):
            return False
        ld, ad = clean(l["description"]), clean(a["description"])
        if len(ld) < 12 or len(ad) < 10:          # LSなし(アシスト専用など)
            return False
        if re.search(r"ダンジョン|ランク経験値|ドロップ率|コイン|獲得|経験値|MP|プラス", ld + ad):
            return False
        if re.search(r"トゲ|ドロップが落ちてくる|ガチャ|召喚", ad):
            return False
        return True

    cands = sorted((m for m in alive if eligible(m)), key=lambda m: -m["id"])
    seen_root, picked = set(), []
    for m in cands:
        if m["evoRootId"] in seen_root:
            continue
        seen_root.add(m["evoRootId"])
        picked.append(m)
        if len(picked) >= TEMPLATE_N:
            break
    picked.sort(key=lambda m: m["id"])   # 古い順 (後ろほど新しい)

    templates = []
    for m in picked:
        a = skills[m["activeSkillId"]]
        l = skills[m["leaderSkillId"]]
        ai = skill_info(a)
        t = {
            "id": m["id"], "name": m["name"],
            "a": [x for x in m["attrs"] if 0 <= x <= 4][:3],
            "t": [x for x in m["types"] if x >= 0 and x not in MATERIAL_TYPES][:3],
            "rar": m["rarity"], "cost": m["cost"],
            "hp": m["hp"]["max"], "atk": m["atk"]["max"], "rcv": m["rcv"]["max"],
            "lb": m.get("limitBreakIncr") or 0,
            "awk": m["awakenings"], "sa": m["superAwakenings"],
            "ls": {"n": l["name"], "d": clean(l["description"])},
            "as": ai, "collab": bool(m.get("collabId")), "assist": bool(m.get("canAssist")),
            "am": mask(ai["d"], ACTIVE_BITS), "lm": mask(clean(l["description"]), LEADER_BITS),
        }
        if a["type"] in (232, 233):   # スキル進化(進化後のスキルが段階的に入れ替わる)
            stages, seen = [], set()
            for sid in a["params"]:
                if sid in seen or sid not in skills or not clean(skills[sid]["description"]):
                    continue
                seen.add(sid)
                stages.append(skill_info(skills[sid]))
            if len(stages) >= 2:
                t["stages"] = stages
        base = by_id.get(m["evoBaseId"])
        if base and base["id"] != m["id"] and base.get("enabled"):
            ba = skills.get(base["activeSkillId"])
            bl = skills.get(base["leaderSkillId"])
            t["pre"] = {
                "rar": base["rarity"], "awk": base["awakenings"][:6],
                "as": skill_info(ba), "ls": {"n": bl["name"], "d": clean(bl["description"])} if bl else None,
            }
        templates.append(t)

    # ステータスのパーセンタイル(Lv99値, ★7以上)
    pool = [m for m in alive if m["rarity"] >= 7 and not set(m["types"]) <= MATERIAL_TYPES]

    def quant(key):
        vals = sorted(m[key]["max"] for m in pool)
        return [vals[min(len(vals) - 1, int(len(vals) * i / 100))] for i in range(101)]

    env = {
        "templates": templates,
        "q": {"hp": quant("hp"), "atk": quant("atk"), "rcv": quant("rcv")},
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d"),
        "newest": picked[-1]["id"] if picked else 0,
    }
    meta = {
        "generatedAt": env["generatedAt"], "total": len(rows),
        "latestId": max(m["id"] for m in alive), "recentCount": len(templates),
    }

    os.makedirs(OUT, exist_ok=True)

    def dump(name, var, obj):
        with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
            f.write("window." + var + "=")
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
            f.write(";\n")
        return os.path.getsize(os.path.join(OUT, name)) / 1e6

    s1 = dump("monsters.js", "PAD_MONS", rows)
    s2 = dump("env.js", "PAD_ENV", env)
    dump("meta.js", "PAD_META", meta)
    evo = sum(1 for t in templates if "pre" in t)
    ev_sk = sum(1 for t in templates if "stages" in t)
    print(f"done: {len(rows)} monsters ({s1:.2f}MB), templates={len(templates)} ({s2:.2f}MB) "
          f"evolving={evo} skill-evolving={ev_sk} newest={meta['latestId']}")


if __name__ == "__main__":
    sys.exit(main())
