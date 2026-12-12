#!/usr/bin/env python3
"""art/ の全身画像(800x420のゲーム画面風カード)から、共通の背景(石壁+床)を推定して art/_bg.png に保存する。
キャラの位置・形は画像ごとに違うので、各ピクセルの中央値を取ると背景だけが残る。アプリはこの背景との差分でキャラを切り抜く。
"""
import glob, sys, random
import numpy as np
from PIL import Image

files = [f for f in glob.glob("art/*.webp")]
if len(files) < 8:
    sys.exit("画像が少なすぎます(8枚以上必要): %d" % len(files))
random.seed(1); random.shuffle(files)
files = files[:400]
arr = []
for f in files:
    im = Image.open(f).convert("RGB")
    if im.size != (800, 420): im = im.resize((800, 420))
    arr.append(np.asarray(im, dtype=np.uint8))
st = np.stack(arr).astype(np.int16)            # S,H,W,3
S = st.shape[0]
# 各ピクセルで「他の画像と最も色が近い画像」の値(最頻値)を背景とする。キャラが半数近く重なっていても壁が残る
cnt = np.zeros(st.shape[:3], dtype=np.int16)
for i in range(S):
    cnt[i] = sum((np.abs(st[i] - st[j]).sum(-1) < 36).astype(np.int16) for j in range(S))
best = cnt.argmax(0)
bg = np.take_along_axis(st, best[None, :, :, None].repeat(3, -1), axis=0)[0].astype(np.uint8)
Image.fromarray(bg).save("art/_bg.png")
print("bg from", len(arr), "images")
