"""Pose analysis of one set: keypoints per frame (RTMPose on the GPU), reps, per-rep metrics and notes.

The result has the shape of VideoResult in src/shared/video.ts. Angles are measured in the image plane,
so the camera view decides what can be judged: depth and body line need the side, knees caving in need
the front. A note is emitted only when the view allows it.
"""

from __future__ import annotations

import numpy as np
import onnxruntime as ort

ort.preload_dlls()
import cv2  # noqa: E402
from rtmlib import Body, PoseTracker  # noqa: E402
from scipy.signal import find_peaks, savgol_filter  # noqa: E402

MODEL = 'rtmpose-x+yolox-x/0.1'

# COCO-17 keypoints, per side
SIDE = {
    'L': dict(shoulder=5, elbow=7, wrist=9, hip=11, knee=13, ankle=15),
    'R': dict(shoulder=6, elbow=8, wrist=10, hip=12, knee=14, ankle=16),
}
MIN_SCORE = 0.3


def angle(a, b, c):
    """Angle ABC in degrees, per frame."""
    v1, v2 = a - b, c - b
    cos = np.sum(v1 * v2, axis=-1) / (np.linalg.norm(v1, axis=-1) * np.linalg.norm(v2, axis=-1) + 1e-9)
    return np.degrees(np.arccos(np.clip(cos, -1, 1)))


def fill(x):
    x = np.asarray(x, dtype=float).copy()
    ok = ~np.isnan(x)
    if ok.sum() < 2:
        return x
    idx = np.arange(len(x))
    x[~ok] = np.interp(idx[~ok], idx[ok], x[ok])
    return x


def smooth(x, fps):
    x = fill(x)
    win = max(5, int(fps * 0.25) | 1)
    return savgol_filter(x, win, 2) if len(x) > win and not np.isnan(x).any() else x


def keypoints(path: str, det_every: int = 5):
    """Keypoints (frames×17×2) and scores (frames×17) of the biggest person, and the fps."""
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    tracker = PoseTracker(Body, det_frequency=det_every, mode='performance', backend='onnxruntime', device='cuda', tracking=False)
    kps, scs = [], []
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        k, s = tracker(frame)
        if len(k):
            i = int(np.argmax([np.ptp(p[:, 0]) * np.ptp(p[:, 1]) for p in k]))
            kps.append(k[i])
            scs.append(s[i])
        else:
            kps.append(np.full((17, 2), np.nan))
            scs.append(np.zeros(17))
    cap.release()
    return np.array(kps), np.array(scs), float(fps)


def view_of(kp, sc):
    """lato / fronte / obliqua from shoulder width against torso length (median over good frames)."""
    good = (sc[:, [5, 6, 11, 12]] > MIN_SCORE).all(axis=1)
    if good.sum() < 5:
        return None
    k = kp[good]
    width = np.linalg.norm(k[:, 5] - k[:, 6], axis=1)
    torso = np.linalg.norm((k[:, 5] + k[:, 6]) / 2 - (k[:, 11] + k[:, 12]) / 2, axis=1)
    r = float(np.median(width / (torso + 1e-9)))
    return 'lato' if r < 0.35 else 'fronte' if r > 0.6 else 'obliqua'


def points(kp, sc, side_names=('hip', 'knee', 'ankle')):
    """The joints of the side facing the camera (more confident), NaN where unsure."""
    best = max(SIDE, key=lambda s: sc[:, [SIDE[s][n] for n in side_names]].mean())
    S = SIDE[best]
    low = sc[:, list(S.values())].min(axis=1) < MIN_SCORE
    P = {n: kp[:, i].astype(float).copy() for n, i in S.items()}
    for n in P:
        P[n][low] = np.nan
    return P, low


def reps_from(signal, fps, valley=True, prominence=40.0):
    """Reps as (start, bottom, end) frame indices around each valley (or peak) of the signal."""
    x = -signal if valley else signal
    rest = np.nanpercentile(x, 5)  # the resting end of the movement
    marks, _ = find_peaks(x, prominence=prominence, distance=max(1, int(fps * 0.8)))
    out = []
    for m in marks:
        a = m
        while a > 0 and x[a] > rest + prominence * 0.25:
            a -= 1
        b = m
        while b < len(x) - 1 and x[b] > rest + prominence * 0.25:
            b += 1
        out.append((a, m, b))
    return out


def rep_row(n, a, m, b, fps, metrics, notes):
    down, up = (m - a) / fps, (b - m) / fps
    if up > 0 and down / up < 0.7 and down < 0.8:
        notes.append('discesa_veloce')
    return dict(
        n=n,
        startS=round(a / fps, 2),
        bottomS=round(m / fps, 2),
        endS=round(b / fps, 2),
        downS=round(down, 2),
        upS=round(up, 2),
        metrics={k: round(float(v), 2) for k, v in metrics.items() if v == v},
        notes=notes,
    )


def trunk_lean(P):
    v = P['shoulder'] - P['hip']
    return np.degrees(np.arctan2(np.abs(v[:, 0]), -v[:, 1]))  # 0 = upright


def squat(kp, sc, fps, view, lunge=False):
    P, _ = points(kp, sc)
    knee_l = smooth(angle(kp[:, 11], kp[:, 13], kp[:, 15]), fps)
    knee_r = smooth(angle(kp[:, 12], kp[:, 14], kp[:, 16]), fps)
    # The lunge's front leg bends most; the squat's two legs move together: the camera-side one is read.
    knee = np.fmin(knee_l, knee_r) if lunge else smooth(angle(P['hip'], P['knee'], P['ankle']), fps)
    lean = smooth(trunk_lean(P), fps)
    thigh = np.nanmedian(np.linalg.norm(P['hip'] - P['knee'], axis=1))
    depth = smooth((P['hip'][:, 1] - P['knee'][:, 1]) / (thigh + 1e-9), fps)  # > 0: hip below knee
    reps = []
    for n, (a, m, b) in enumerate(reps_from(knee, fps), 1):
        metrics = dict(kneeMinDeg=knee[m], trunkMaxDeg=np.nanmax(lean[a : b + 1]), depthRatio=depth[m])
        notes = []
        if view in ('lato', 'obliqua'):
            if knee[m] > (110 if lunge else 100) and depth[m] < 0:
                notes.append('poco_profondo')
            if np.nanmax(lean[a : b + 1]) > (30 if lunge else 50):
                notes.append('busto_inclinato')
        if view == 'fronte' and not lunge:
            kw = np.linalg.norm(kp[m, 13] - kp[m, 14])
            aw = np.linalg.norm(kp[m, 15] - kp[m, 16])
            metrics['kneeToAnkleWidth'] = kw / (aw + 1e-9)
            if kw < 0.8 * aw:
                notes.append('ginocchia_dentro')
        if knee[b] < np.nanpercentile(knee, 95) - 20:
            notes.append('estensione_incompleta')
        reps.append(rep_row(n, a, m, b, fps, metrics, notes))
    return reps


def glute_bridge(kp, sc, fps, view):
    P, _ = points(kp, sc, ('shoulder', 'hip', 'knee'))
    hip = smooth(angle(P['shoulder'], P['hip'], P['knee']), fps)
    reps = []
    # The top of the bridge is a peak of the hip angle.
    for n, (a, m, b) in enumerate(reps_from(hip, fps, valley=False, prominence=25), 1):
        notes = ['bacino_basso'] if view != 'fronte' and hip[m] < 165 else []
        reps.append(rep_row(n, a, m, b, fps, dict(hipMaxDeg=hip[m], hipMinDeg=np.nanmin(hip[a : b + 1])), notes))
    return reps


def push_up(kp, sc, fps, view):
    P, _ = points(kp, sc, ('shoulder', 'elbow', 'wrist'))
    elbow = smooth(angle(P['shoulder'], P['elbow'], P['wrist']), fps)
    body = smooth(angle(P['shoulder'], P['hip'], P['ankle']), fps)
    reps = []
    for n, (a, m, b) in enumerate(reps_from(elbow, fps, prominence=35), 1):
        notes = []
        if view != 'fronte':
            if elbow[m] > 100:
                notes.append('poco_profondo')
            if np.nanmin(body[a : b + 1]) < 160:
                notes.append('bacino_cede')
        if max(elbow[a], elbow[b]) < 155:
            notes.append('estensione_incompleta')
        reps.append(rep_row(n, a, m, b, fps, dict(elbowMinDeg=elbow[m], bodyLineMinDeg=np.nanmin(body[a : b + 1])), notes))
    return reps


ANALYZERS = {
    'squat': lambda kp, sc, fps, view: squat(kp, sc, fps, view),
    'affondo_indietro': lambda kp, sc, fps, view: squat(kp, sc, fps, view, lunge=True),
    'glute_bridge': glute_bridge,
    'flessioni': push_up,
}


def analyze(path: str, move: str) -> dict:
    kp, sc, fps = keypoints(path)
    if not len(kp) or (sc.max(axis=1) < MIN_SCORE).all():
        raise ValueError('no person found in the video')
    view = view_of(kp, sc)
    low = int((np.sort(sc, axis=1)[:, 4] < MIN_SCORE).sum())  # frames where even the 5th best joint is unsure
    reps = ANALYZERS[move](kp, sc, fps, view)
    return dict(reps=reps, view=view, fps=round(fps, 2), frames=int(len(kp)), lowConfidenceFrames=low, model=MODEL)
