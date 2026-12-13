"""Library videos: recording time, place, size and length from the container, and a frame as preview."""
from pathlib import Path

import pytest

av = pytest.importorskip("av")
np = pytest.importorskip("numpy")

from app.services import library_service as lib


def _clip(path: Path) -> Path:
    with av.open(str(path), "w") as out:
        out.metadata["creation_time"] = "2026-07-31T13:59:00.000000Z"
        out.metadata["location"] = "+40.7128-074.0060/"
        stream = out.add_stream("mpeg4", rate=10)
        stream.width, stream.height, stream.pix_fmt = 64, 48, "yuv420p"
        for i in range(30):
            frame = av.VideoFrame.from_ndarray(np.full((48, 64, 3), i * 8, dtype=np.uint8), format="rgb24")
            for packet in stream.encode(frame):
                out.mux(packet)
        for packet in stream.encode():
            out.mux(packet)
    return path


def test_video_meta_reads_utc_time_as_polish_and_place(tmp_path):
    meta = lib.read_video_meta(_clip(tmp_path / "clip.mp4"))
    assert meta["taken_at"] == "2026-07-31T15:59:00"  # 13:59 UTC = 15:59 in Warsaw (summer)
    assert (meta["lat"], meta["lon"]) == (40.7128, -74.006)
    assert (meta["width"], meta["height"]) == (64, 48)
    assert meta["duration"] == 3.0


def test_video_frame_is_a_preview(tmp_path):
    img = lib._video_frame(_clip(tmp_path / "clip.mp4"), 480)
    assert img.size == (64, 48)


def test_unreadable_video_gives_nothing(tmp_path):
    bad = tmp_path / "bad.mp4"
    bad.write_bytes(b"not a video")
    assert lib.read_video_meta(bad) == {}
