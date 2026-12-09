"""Process queued videos on CUDA when available, otherwise on CPU."""

import argparse
import logging
import os
import re
import time
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

import cv2
import psycopg
from rapidocr_onnxruntime import RapidOCR

VERSION = "overlap-near-v1"
BACKEND = Path(__file__).resolve().parents[1] / "backend"


@lru_cache(maxsize=1)
def ocr_model():
    return RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)


def camera_data(cap, offset_ms):
    cap.set(cv2.CAP_PROP_POS_MSEC, offset_ms)
    ok, frame = cap.read()
    if not ok:
        return None, None, None
    strip = frame[int(frame.shape[0] * 0.94) :]
    words, _ = ocr_model()(strip)
    text = "".join(word[1] for word in words or []).replace(" ", "").upper()
    coords = re.search(
        r"([EW])(\d{1,3}\.\d{4})[,，]?([NS])(\d{1,2}\.\d{4})(?!\d)", text
    )
    lat = lon = stamp = None
    if coords:
        lon = float(coords[2]) * (-1 if coords[1] == "W" else 1)
        lat = float(coords[4]) * (-1 if coords[3] == "S" else 1)
        if abs(lat) > 90 or abs(lon) > 180:
            lat = lon = None
    clock = re.search(r"\d{4}-\d{2}-\d{2}\d{2}:\d{2}:\d{2}", text)
    if clock:
        try:
            stamp = datetime.strptime(clock[0], "%Y-%m-%d%H:%M:%S").replace(
                tzinfo=timezone(timedelta(hours=7))
            )
        except ValueError:
            pass
    return lat, lon, stamp


def report_stage(db, stage, video_id=None):
    db.execute(
        "UPDATE ai_worker_status SET stage=%s, video_id=%s WHERE singleton",
        (stage, video_id),
    )


def process(db, storage, video_id, key, analyze):

    video = (storage / key).resolve()
    if not video.is_relative_to(storage):
        raise ValueError("Invalid video storage key")
    results = analyze(video)
    report_stage(db, "reading_gps", video_id)
    prepared = []
    cap = cv2.VideoCapture(str(video))
    try:
        for (track, side), tags in results:
            first = min(item[0] for item in tags.values())
            last = max(item[1] for item in tags.values())
            prepared.append((track, side, tags, first, last, camera_data(cap, first)))
    finally:
        cap.release()
    report_stage(db, "saving", video_id)
    with db.transaction():
        active = db.execute(
            "SELECT id FROM video_uploads WHERE id=%s AND deleted_at IS NULL FOR UPDATE",
            (video_id,),
        ).fetchone()
        if not active:
            return
        for track, side, tags, first, last, gps in prepared:
            evidence = []
            for tag, (ms, _, image) in sorted(
                tags.items(), key=lambda pair: pair[1][0]
            ):
                relative = f"frames/{video_id}/{VERSION}/{track}-{tag}.jpg"
                evidence.append((tag, ms, relative))
            detection = db.execute(
                """INSERT INTO detections
                (video_id,side,event_key,model_version,frame_offset_ms,end_offset_ms,frame_storage_key,
                 camera_latitude,camera_longitude,captured_at,risk_level)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'pending')
                ON CONFLICT (video_id,model_version,event_key) DO NOTHING RETURNING id""",
                (
                    video_id,
                    side,
                    str(track),
                    VERSION,
                    first,
                    last,
                    evidence[0][2],
                    *gps,
                ),
            ).fetchone()
            if not detection:
                continue
            for tag, _, relative in evidence:
                target = storage / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                tmp = target.with_suffix(".tmp")
                tmp.write_bytes(tags[tag][2])
                tmp.replace(target)
            with db.cursor() as cur:
                cur.executemany(
                    """INSERT INTO detection_evidence
                    (detection_id,tag,frame_offset_ms,frame_storage_key) VALUES (%s,%s,%s,%s)""",
                    [(detection[0], *row) for row in evidence],
                )
        db.execute(
            "UPDATE video_uploads SET status='processed',processed_at=now(),processing_error=NULL WHERE id=%s",
            (video_id,),
        )


def main():
    from dotenv import load_dotenv

    load_dotenv(BACKEND / ".env")
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--once", action="store_true", help="Process at most one queued upload"
    )
    args = parser.parse_args()

    storage = Path(os.getenv("VIDEO_UPLOAD_DIR") or BACKEND / "data/videos").resolve()
    with psycopg.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=os.getenv("DB_PORT", "5432"),
        dbname=os.getenv("DB_NAME", "dashcam_patrol"),
        user=os.getenv("DB_USER", "postgres"),
        password=os.getenv("DB_PASSWORD", ""),
        sslmode=os.getenv("DB_SSLMODE", "disable"),
        autocommit=True,
    ) as db:
        # A session lock is released on disconnect, including after worker crashes.
        if not db.execute("SELECT pg_try_advisory_lock(72894301)").fetchone()[0]:
            raise SystemExit("Another AI worker owns the queue")
        db.execute("""INSERT INTO ai_worker_status (session_pid, stage)
            VALUES (pg_backend_pid(), 'loading')
            ON CONFLICT (singleton) DO UPDATE SET session_pid=EXCLUDED.session_pid,
            stage=EXCLUDED.stage, device=NULL, video_id=NULL""")
        from pipeline import analyze
        from models import device_label

        db.execute("UPDATE ai_worker_status SET device=%s, stage='idle' WHERE singleton", (device_label,))

        while True:
            with db.transaction():
                job = db.execute("""UPDATE video_uploads SET status='processing',processing_started_at=now(),processing_error=NULL
                    WHERE id=(SELECT id FROM video_uploads WHERE status IN ('queued','processing') AND deleted_at IS NULL
                    ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id,storage_key""").fetchone()
                if job:
                    report_stage(db, "analyzing", job[0])
            if job:
                try:
                    process(db, storage, *job, analyze)
                except Exception as err:
                    db.execute(
                        "UPDATE video_uploads SET status='failed',processing_error=%s WHERE id=%s",
                        (str(err)[:1000], job[0]),
                    )
                    logging.exception("Processing failed for %s", job[0])
                    if args.once:
                        raise
                finally:
                    report_stage(db, "idle")
            if args.once:
                break
            if not job:
                time.sleep(3)


if __name__ == "__main__":
    main()
