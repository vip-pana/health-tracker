"""Video analysis worker: asks the Health Tracker server for queued set videos, analyses them on the
GPU (analyze.py) and posts the result back. It only calls out: the PC needs no open port.

    HT_SERVER=https://nunmollapp.com HT_WORKER_TOKEN=... python worker.py [--once]

The token is the server's VIDEO_WORKER_TOKEN. The video is written to a temporary file and deleted
right after the analysis.
"""

from __future__ import annotations

import argparse
import json
import os
import socket
import sys
import tempfile
import time
import traceback
import urllib.request

from analyze import analyze

SERVER = os.environ.get('HT_SERVER', 'http://localhost:3000').rstrip('/')
TOKEN = os.environ.get('HT_WORKER_TOKEN', '')
NAME = os.environ.get('HT_WORKER_NAME', socket.gethostname())[:60]
IDLE_SEC = 5


def call(method: str, path: str, body: dict | None = None, raw: bool = False):
    req = urllib.request.Request(
        f'{SERVER}/api/video/worker{path}',
        method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={'authorization': f'Bearer {TOKEN}', **({'content-type': 'application/json'} if body is not None else {})},
    )
    with urllib.request.urlopen(req, timeout=120) as res:
        data = res.read()
    return data if raw else json.loads(data)


def work_once() -> bool:
    """Claim and analyse one job. False when the queue is empty."""
    job = call('POST', '/claim', {'worker': NAME})['job']
    if not job:
        return False
    started = time.time()
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, f"{job['id']}.video")
        with open(path, 'wb') as f:
            f.write(call('GET', f"/jobs/{job['id']}/video", raw=True))
        try:
            result = analyze(path, job['move'])
            call('POST', f"/jobs/{job['id']}/result", {'result': result})
            print(f"job {job['id']} ({job['move']}): {len(result['reps'])} reps, view {result['view']}, {time.time() - started:.1f}s", flush=True)
        except Exception as e:  # noqa: BLE001 - every failure goes back to the server as the job's error
            traceback.print_exc()
            call('POST', f"/jobs/{job['id']}/result", {'error': f'{type(e).__name__}: {e}'[:2000]})
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--once', action='store_true', help='analyse at most one job and exit')
    args = ap.parse_args()
    # A Windows console or a redirect may not be UTF-8: never crash on a printed arrow or accent.
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding='utf-8', errors='replace')
    if not TOKEN:
        sys.exit('HT_WORKER_TOKEN is not set')
    print(f'worker {NAME} → {SERVER}', flush=True)
    while True:
        try:
            busy = work_once()
        except Exception:  # noqa: BLE001 - the server or the network is down: wait and retry
            traceback.print_exc()
            busy = False
        if args.once:
            return
        if not busy:
            time.sleep(IDLE_SEC)


if __name__ == '__main__':
    main()
