"""Full technical metadata of one photo, read from the file itself.

The record stores only a handful of EXIF fields (camera, lens, exposure
triangle), copied in the browser at upload time; frames linked from the NAS
store even less (date, GPS, pixel size). The photo viewer wants everything the
file knows, whatever its origin — so this reads the file on request (uploaded
copy under `images_path`, or the original on the NAS share) and returns one
normalised dict. Nothing is written anywhere; results are cached in memory per
(path, mtime, size).

Every field is optional and any failure degrades to fewer fields, never to an
error: a viewer must open even for a file Pillow cannot parse.
"""
from __future__ import annotations

import logging
from datetime import datetime
from fractions import Fraction
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, Optional
from urllib.parse import unquote, urlsplit

from .image_service import _asset_relative_path, _resolve_existing_image_rel, _safe_image_candidate

logger = logging.getLogger(__name__)

# ── enumerations (EXIF 2.32) ─────────────────────────────────────────────────

_PROGRAMS = {
    0: None, 1: "Manualny", 2: "Program (P)", 3: "Priorytet przysłony (A)",
    4: "Priorytet migawki (S)", 5: "Program kreatywny", 6: "Program akcji",
    7: "Portret", 8: "Krajobraz",
}
_METERING = {
    0: None, 1: "Uśredniony", 2: "Centralnie ważony", 3: "Punktowy",
    4: "Wielopunktowy", 5: "Matrycowy", 6: "Częściowy", 255: "Inny",
}
_WHITE_BALANCE = {0: "Automatyczny", 1: "Ręczny"}
_EXPOSURE_MODE = {0: "Automatyczna", 1: "Ręczna", 2: "Bracketing"}
_SCENE = {0: "Standardowa", 1: "Krajobraz", 2: "Portret", 3: "Nocna"}
_LIGHT_SOURCE = {
    0: None, 1: "Światło dzienne", 2: "Fluorescencyjne", 3: "Żarowe", 4: "Lampa błyskowa",
    9: "Słonecznie", 10: "Pochmurnie", 11: "Cień", 17: "Standard A", 18: "Standard B",
    19: "Standard C", 20: "D55", 21: "D65", 22: "D75", 23: "D50", 255: "Inne",
}
_ORIENTATION = {
    1: "Normalna", 2: "Odbicie poziome", 3: "Obrót 180°", 4: "Odbicie pionowe",
    5: "Odbicie + obrót 90° w lewo", 6: "Obrót 90° w prawo",
    7: "Odbicie + obrót 90° w prawo", 8: "Obrót 90° w lewo",
}
_COLOR_SPACE = {1: "sRGB", 2: "Adobe RGB", 0xFFFF: "Nieskalibrowana"}
_SENSING = {
    1: None, 2: "Matryca jednoukładowa", 3: "Dwuukładowa", 4: "Trójukładowa",
    5: "Sekwencyjna kolorowa", 7: "Trójliniowa", 8: "Sekwencyjna liniowa",
}
_CONTRAST_LIKE = {0: "Normalny", 1: "Niski", 2: "Wysoki"}

_MODE_LABELS = {
    "1": "1-bit", "L": "Skala szarości", "LA": "Skala szarości + alfa", "P": "Paleta",
    "RGB": "RGB", "RGBA": "RGBA", "CMYK": "CMYK", "YCbCr": "YCbCr", "I;16": "16-bit szarość",
    "I": "32-bit", "F": "Zmiennoprzecinkowy",
}
# sum of the IJG standard luminance table (Annex K.1) — quality 50
_STD_LUMA_SUM = sum((
    16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55,
    14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
    18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92,
    49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
))
_BITS = {"1": 1, "L": 8, "LA": 8, "P": 8, "RGB": 8, "RGBA": 8, "CMYK": 8, "YCbCr": 8, "I;16": 16, "I": 32, "F": 32}


# ── value helpers ─────────────────────────────────────────────────────────────

def _num(value: Any) -> Optional[float]:
    """IFDRational, tuples (num, den), ints and floats → float."""
    if value is None:
        return None
    try:
        if isinstance(value, tuple) and len(value) == 2:
            num, den = value
            return float(num) / float(den) if den else None
        result = float(value)
    except (TypeError, ValueError, ZeroDivisionError):
        return None
    if result != result or result in (float("inf"), float("-inf")):  # NaN / ±inf
        return None
    return result


def _text(value: Any) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, bytes):
        # UserComment and friends start with an 8-byte charset marker
        for marker in (b"ASCII\x00\x00\x00", b"UNICODE\x00", b"\x00" * 8):
            if value.startswith(marker):
                value = value[8:]
                break
        try:
            value = value.decode("utf-8")
        except UnicodeDecodeError:
            value = value.decode("latin-1", errors="ignore")
    text = str(value).replace("\x00", "").strip()
    return text or None


def _enum(table: Dict[int, Optional[str]], value: Any) -> Optional[str]:
    try:
        return table.get(int(value))
    except (TypeError, ValueError):
        return None


def _exif_datetime(raw: Any) -> Optional[str]:
    text = _text(raw)
    if not text:
        return None
    text = text.replace("/", ":")
    for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y:%m:%d %H:%M", "%Y:%m:%d"):
        try:
            return datetime.strptime(text[:19], fmt).strftime("%Y-%m-%dT%H:%M:%S")
        except ValueError:
            continue
    return None


def _dms(value: Any, ref: Any) -> Optional[float]:
    try:
        d, m, s = (_num(x) or 0.0 for x in value)
    except (TypeError, ValueError):
        return None
    deg = d + m / 60 + s / 3600
    if str(_text(ref) or "").upper() in ("S", "W"):
        deg = -deg
    return round(deg, 7)


def _flash(value: Any) -> Optional[Dict[str, Any]]:
    try:
        bits = int(value)
    except (TypeError, ValueError):
        return None
    if bits & 0x20:  # no flash function
        return {"fired": False, "label": "Brak lampy"}
    fired = bool(bits & 0x01)
    mode = (bits >> 3) & 0x03
    parts = ["Błysnęła" if fired else "Nie błysnęła"]
    if mode == 3:
        parts.append("tryb auto")
    elif mode == 1:
        parts.append("wymuszona")
    elif mode == 2:
        parts.append("wyłączona")
    if bits & 0x40:
        parts.append("redukcja czerwonych oczu")
    return {"fired": fired, "label": ", ".join(parts)}


def _shutter_label(seconds: Optional[float]) -> Optional[str]:
    if not seconds or seconds <= 0:
        return None
    if seconds >= 1:
        return f"{seconds:g} s"
    frac = Fraction(seconds).limit_denominator(16000)
    if frac.numerator == 1:
        return f"1/{frac.denominator} s"
    return f"1/{round(1 / seconds)} s"


def _gcd_ratio(w: int, h: int) -> Optional[str]:
    if not w or not h:
        return None
    common = {(3, 2), (4, 3), (16, 9), (1, 1), (5, 4), (21, 9), (2, 1), (16, 10), (7, 5), (3, 1)}
    ratio = w / h
    flip = ratio < 1
    r = 1 / ratio if flip else ratio
    for a, b in common:
        if abs(r - a / b) < 0.012:
            return f"{b}:{a}" if flip else f"{a}:{b}"
    return f"{ratio:.2f}:1"


# ── locating the file ─────────────────────────────────────────────────────────

def upload_file_path(image_path: Optional[str]) -> Optional[Path]:
    """`/api/images/uploads/1/x.jpg?expires=…&sig=…` → the file on disk."""
    if not image_path:
        return None
    path_part = unquote(urlsplit(image_path).path)
    rel = _asset_relative_path(path_part)
    if not rel:
        return None
    rel = _resolve_existing_image_rel(rel) or rel  # same case/folder fallback as reads
    candidate = _safe_image_candidate(rel)
    if candidate and candidate.is_file():
        return candidate
    return None


# ── reading ───────────────────────────────────────────────────────────────────

def read_file_meta(path: Path) -> Dict[str, Any]:
    try:
        st = path.stat()
    except OSError:
        return {"available": False}
    return dict(_read_cached(str(path), st.st_mtime_ns, st.st_size))


@lru_cache(maxsize=256)
def _read_cached(path_str: str, _mtime_ns: int, size: int) -> Dict[str, Any]:
    path = Path(path_str)
    out: Dict[str, Any] = {
        "available": True,
        "file": {"name": path.name, "sizeBytes": size, "extension": path.suffix.lstrip(".").upper() or None},
    }
    try:
        from .library_service import _ensure_heif
        _ensure_heif()
    except Exception:
        pass
    try:
        from PIL import Image
    except ImportError:
        return out

    try:
        with Image.open(path) as img:
            _read_image(img, out)
    except Exception:
        logger.debug("EXIF read failed for %s", path, exc_info=True)
    out["file"] = _clean(out["file"])
    return out


def _read_image(img, out: Dict[str, Any]) -> None:
    file_info = out["file"]
    width, height = img.size
    exif = img.getexif()
    orientation = exif.get(274) if exif else None
    if orientation in (5, 6, 7, 8):
        width, height = height, width
    file_info.update({
        "format": img.format,
        "formatDescription": getattr(img, "format_description", None),
        "width": width,
        "height": height,
        "megapixels": round(width * height / 1_000_000, 1) if width and height else None,
        "aspect": _gcd_ratio(width, height),
        "colorMode": _MODE_LABELS.get(img.mode, img.mode),
        "bitDepth": _BITS.get(img.mode),
        "frames": getattr(img, "n_frames", 1) if getattr(img, "n_frames", 1) > 1 else None,
        "progressive": bool(img.info.get("progressive") or img.info.get("progression")) or None,
    })
    dpi = img.info.get("dpi")
    if dpi and _num(dpi[0]):
        file_info["dpi"] = round(_num(dpi[0]) or 0)
    icc = img.info.get("icc_profile")
    if icc:
        try:
            from PIL import ImageCms
            import io
            profile = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            file_info["iccProfile"] = (ImageCms.getProfileDescription(profile) or "").strip() or None
        except Exception:
            file_info["iccProfile"] = "Osadzony"
    if img.format == "JPEG":
        try:
            # luminance quantization table vs the libjpeg standard one → the
            # quality setting it was saved with (exact for libjpeg encoders,
            # an estimate for camera firmware)
            q = img.quantization
            if q and 0 in q and len(q[0]) == 64:
                scale = sum(q[0]) * 100 / _STD_LUMA_SUM
                quality = (200 - scale) / 2 if scale <= 100 else 5000 / scale
                file_info["jpegQuality"] = max(1, min(100, round(quality)))
        except Exception:
            pass

    if not exif:
        return

    try:
        sub = exif.get_ifd(0x8769)
    except Exception:
        sub = {}
    try:
        gps = exif.get_ifd(0x8825)
    except Exception:
        gps = {}

    make = _text(exif.get(271))
    model = _text(exif.get(272))
    if make and model and model.lower().startswith(make.split()[0].lower()):
        camera = model
    else:
        camera = " ".join(p for p in (make, model) if p) or None
    lens = _text(sub.get(42036))
    lens_make = _text(sub.get(42035))
    lens_spec = sub.get(42034)
    lens_range = None
    if lens_spec and isinstance(lens_spec, (tuple, list)) and len(lens_spec) == 4:
        fmin, fmax, amin, amax = (_num(v) for v in lens_spec)
        if fmin:
            focal = f"{fmin:g}" if not fmax or fmax == fmin else f"{fmin:g}–{fmax:g}"
            aperture = f" f/{amin:g}" if amin else ""
            if amin and amax and amax != amin:
                aperture = f" f/{amin:g}–{amax:g}"
            lens_range = f"{focal} mm{aperture}"
    out["camera"] = _clean({
        "make": make,
        "model": model,
        "camera": camera,
        "lens": lens,
        "lensMake": lens_make,
        "lensRange": lens_range,
        "bodySerial": _text(sub.get(42033)),
        "lensSerial": _text(sub.get(42037)),
        "software": _text(exif.get(305)),
        "owner": _text(sub.get(42032)),
        "sensing": _enum(_SENSING, sub.get(41495)),
    })

    exposure_time = _num(sub.get(33434))
    f_number = _num(sub.get(33437))
    if not f_number:
        av = _num(sub.get(37378))
        f_number = round(2 ** (av / 2), 1) if av is not None else None
    if not exposure_time:
        tv = _num(sub.get(37377))
        exposure_time = 2 ** (-tv) if tv is not None else None
    iso = sub.get(34855)
    if isinstance(iso, (tuple, list)):
        iso = iso[0] if iso else None
    iso_n = _num(iso)
    focal = _num(sub.get(37386))
    focal35 = _num(sub.get(41989))
    bias = _num(sub.get(37380))
    distance = _num(sub.get(37382))
    zoom = _num(sub.get(41988))
    brightness = _num(sub.get(37379))
    ev = None
    if f_number and exposure_time and exposure_time > 0:
        import math
        ev100 = math.log2(f_number ** 2 / exposure_time)
        if iso_n and iso_n > 0:
            ev100 -= math.log2(iso_n / 100)
        ev = round(ev100, 1)
    out["exposure"] = _clean({
        "exposureTime": exposure_time,
        "shutter": _shutter_label(exposure_time),
        "fNumber": round(f_number, 1) if f_number else None,
        "iso": int(iso_n) if iso_n else None,
        "focalLength": round(focal, 1) if focal else None,
        "focalLength35": int(focal35) if focal35 else None,
        "cropFactor": round(focal35 / focal, 2) if focal and focal35 else None,
        "exposureBias": round(bias, 2) if bias is not None else None,
        "ev100": ev,
        "program": _enum(_PROGRAMS, sub.get(34850)),
        "metering": _enum(_METERING, sub.get(37383)),
        "flash": _flash(sub.get(37385)),
        "whiteBalance": _enum(_WHITE_BALANCE, sub.get(41987)),
        "lightSource": _enum(_LIGHT_SOURCE, sub.get(37384)),
        "exposureMode": _enum(_EXPOSURE_MODE, sub.get(41986)),
        "scene": _enum(_SCENE, sub.get(41990)),
        "subjectDistance": round(distance, 2) if distance and distance < 4e9 else None,
        "digitalZoom": round(zoom, 2) if zoom and zoom > 1 else None,
        "brightness": round(brightness, 2) if brightness is not None else None,
        "contrast": _enum(_CONTRAST_LIKE, sub.get(41992)),
        "saturation": _enum(_CONTRAST_LIKE, sub.get(41993)),
        "sharpness": _enum({0: "Normalna", 1: "Miękka", 2: "Twarda"}, sub.get(41994)),
    })

    out["time"] = _clean({
        "original": _exif_datetime(sub.get(36867)),
        "digitized": _exif_datetime(sub.get(36868)),
        "modified": _exif_datetime(exif.get(306)),
        "offset": _text(sub.get(36881)) or _text(sub.get(36880)),
        "subsec": _text(sub.get(37521)),
    })

    out["image"] = _clean({
        "orientation": _ORIENTATION.get(orientation) if orientation and orientation != 1 else None,
        "colorSpace": _enum(_COLOR_SPACE, sub.get(40961)),
        "description": _text(exif.get(270)),
        "artist": _text(exif.get(315)),
        "copyright": _text(exif.get(33432)),
        "userComment": _text(sub.get(37510)),
        "uniqueId": _text(sub.get(42016)),
    })

    if gps:
        lat = _dms(gps.get(2), gps.get(1))
        lon = _dms(gps.get(4), gps.get(3))
        alt = _num(gps.get(6))
        if alt is not None and gps.get(5) in (1, b"\x01"):
            alt = -alt
        direction = _num(gps.get(17))
        speed = _num(gps.get(13))
        speed_ref = _text(gps.get(12)) or "K"
        if speed is not None:
            speed = speed * {"K": 1, "M": 1.609344, "N": 1.852}.get(speed_ref.upper(), 1)
        stamp = None
        date_raw = _text(gps.get(29))
        time_raw = gps.get(7)
        if date_raw and time_raw:
            try:
                h, m, s = (int(_num(x) or 0) for x in time_raw)
                stamp = f"{date_raw.replace(':', '-')}T{h:02d}:{m:02d}:{s:02d}Z"
            except (TypeError, ValueError):
                stamp = None
        accuracy = _num(gps.get(31))
        out["gps"] = _clean({
            "lat": lat if lat is not None and (lat or lon) else None,
            "lon": lon if lon is not None and (lat or lon) else None,
            "altitude": round(alt, 1) if alt is not None else None,
            "direction": round(direction, 1) if direction is not None else None,
            "directionRef": "geograficzny" if _text(gps.get(16)) == "T" else ("magnetyczny" if _text(gps.get(16)) == "M" else None),
            "speedKmh": round(speed, 1) if speed is not None else None,
            "timestamp": stamp,
            "accuracy": round(accuracy, 1) if accuracy else None,
            "satellites": _text(gps.get(8)),
        })


def _clean(d: Dict[str, Any]) -> Dict[str, Any]:
    return {k: v for k, v in d.items() if v not in (None, "", {}, [])}


_BORROWED = ("camera", "exposure", "time", "image", "gps")


def lacks_exif(meta: Dict[str, Any]) -> bool:
    """An upload recompressed before EXIF was kept (or stripped by the sender)."""
    return not meta.get("exposure") and not (meta.get("time") or {}).get("original")


def borrow(meta: Dict[str, Any], twin: Dict[str, Any], twin_name: str) -> Dict[str, Any]:
    """Fill what an upload's file no longer says from its original on the NAS;
    the file block (size, pixels, JPEG quality) stays the upload's own."""
    out = dict(meta)
    took = False
    for key in _BORROWED:
        theirs = twin.get(key)
        if not isinstance(theirs, dict) or not theirs:
            continue
        mine = out.get(key) if isinstance(out.get(key), dict) else {}
        merged = {**theirs, **mine}
        if merged != mine:
            out[key] = merged
            took = True
    if took:
        out["borrowedFrom"] = twin_name
    return out


# ── public entry point ───────────────────────────────────────────────────────

def photo_exif(photo: Dict[str, Any], file_path: Optional[Path]) -> Dict[str, Any]:
    """What the file says about itself. The viewer lays it over the record's
    own fields (camera, lens, exposure — copied in the browser from the
    original, and the only copy left when an older oversized upload was
    recompressed without its EXIF)."""
    is_video = photo.get("mediaType") == "video"
    out: Dict[str, Any] = {"available": False}
    if file_path is not None:
        if is_video:
            try:
                st = file_path.stat()
                out = {
                    "available": True,
                    "file": {
                        "name": file_path.name, "sizeBytes": st.st_size,
                        "extension": file_path.suffix.lstrip(".").upper() or None,
                    },
                }
            except OSError:
                out = {"available": False}
        else:
            out = read_file_meta(file_path)
    out["source"] = photo.get("source") or "upload"
    out["mediaType"] = "video" if is_video else "photo"
    return out
