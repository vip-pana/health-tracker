# Worker per l'analisi video

Gira sul PC con la scheda NVIDIA (RTX 3060 di Andrea o di Pana). Chiede al server i video delle serie in coda, li analizza con RTMPose sulla GPU (`analyze.py`) e rimanda il risultato. Il PC chiama il server e non deve essere raggiungibile da fuori.

## Installazione (Windows o Linux)

```
python -m venv ht-pose
ht-pose\Scripts\pip install -r requirements.txt      # Linux: ht-pose/bin/pip
```

Serve il driver NVIDIA con CUDA 13 (`nvidia-smi`); le librerie CUDA arrivano con `onnxruntime-gpu[cuda,cudnn]`. Al primo avvio scarica i modelli (YOLOX-x per trovare la persona, RTMPose-x per i punti del corpo) in `~/.cache/rtmlib`.

## Avvio

```
set HT_SERVER=https://nunmollapp.com
set HT_WORKER_TOKEN=<VIDEO_WORKER_TOKEN del server>
ht-pose\Scripts\python worker.py
```

`--once` analizza al massimo un video ed esce. `HT_WORKER_NAME` dà un nome al PC (di default il nome del computer). Se il PC si spegne a metà, il video torna in coda dopo 15 minuti.

## Cosa misura

Per ogni movimento (`src/shared/video.ts`) l'angolo principale divide la serie in ripetizioni: ginocchio (squat, affondi indietro), anca (glute bridge), gomito (flessioni). Per ogni ripetizione: tempi di discesa e di salita, angoli minimi e massimi, e le osservazioni che l'inquadratura permette (la profondità solo di lato, le ginocchia verso l'interno solo di fronte). Le soglie sono un primo tentativo, da tarare sull'archivio di prova etichettato da Andrea e Pana.
