"""S.E.R.A. — FastAPI REST Sunucusu (3. Aşama)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.services.hybrid_analyzer import SERAHybridAnalyzer
from backend.services.image_processor import SERAImageProcessor

APP_VERSION = "1.0.0"
MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_MIME_TYPES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}

app = FastAPI(
    title="S.E.R.A. API",
    description="Segmentasyon ve Erken Risk Analizi (OpenCV ve MobileNetV2 Hibrit API)",
    version=APP_VERSION,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

analyzer = SERAHybridAnalyzer()


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    detail = exc.detail if isinstance(exc.detail, str) else "İstek doğrulama hatası."
    return JSONResponse(status_code=exc.status_code, content={"error": detail})


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, _exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={"error": "Görüntü işlenirken beklenmeyen bir sunucu hatası oluştu."},
    )


async def _read_upload(upload: UploadFile) -> bytes:
    ext = Path(upload.filename or "").suffix.lower()
    ctype = (upload.content_type or "").lower()
    if ext and ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Yalnızca JPG, PNG veya WEBP yükleyebilirsiniz.")
    if ctype and ctype not in ALLOWED_MIME_TYPES:
        raise HTTPException(status_code=400, detail="Desteklenmeyen içerik türü; JPG, PNG veya WEBP seçin.")
    data = await upload.read()
    if not data:
        raise HTTPException(status_code=400, detail="Boş dosya gönderildi; geçerli bir görsel seçin.")
    if len(data) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="Dosya boyutu 10 MB sınırını aşıyor.")
    return data


def _validate_params(kernel_size: int, mode: str) -> tuple[int, str]:
    try:
        return SERAImageProcessor.validate_params(kernel_size, mode)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


def _format_report(raw: dict[str, Any]) -> dict[str, Any]:
    out = dict(raw)
    stages_bgr = out.pop("stages_bgr", None)
    if stages_bgr:
        out["images"] = {
            k: SERAImageProcessor.encode_image_base64(img)
            for k, img in stages_bgr.items()
        }
    out["cnn_disease_probability"] = out.get("disease_probability")
    out["cnn_training_source"] = "real" if out.get("cnn_available") else None
    if not out.get("is_valid_plant", True) and not out.get("advisory_note"):
        out["advisory_note"] = out.get("warning") or "Geçerli bitki veya meyve tespit edilemedi."
    return out


@app.get("/health")
async def health_check() -> dict[str, Any]:
    cnn_loaded = analyzer.model is not None
    return {
        "status": "ok",
        "service": "S.E.R.A.",
        "version": APP_VERSION,
        "cnn_model_loaded": cnn_loaded,
        "mode": "hybrid_opencv_cnn" if cnn_loaded else "opencv_only",
    }


def _opencv_confirms_plant(cv_res: dict[str, Any]) -> bool:
    if not cv_res.get("object_detected") or "stages_bgr" not in cv_res:
        return False
    orig = cv_res["stages_bgr"]["original"]
    mask = cv_res["stages_bgr"]["object_mask"]
    total_frame = orig.shape[0] * orig.shape[1]
    obj_px = int(cv_res.get("total_object_pixels", 0))
    if total_frame == 0 or (obj_px / float(total_frame)) < 0.06:
        return False
    # Nesne içinde canlı bitki veya meyve renk profili (HSV H: 0-88 / 155-179, S>=52) baskın mı kontrol et
    h_c, s_c, v_c = cv2.split(cv2.cvtColor(orig, cv2.COLOR_BGR2HSV))
    obj = mask > 0
    plant_px = np.count_nonzero(obj & (s_c >= 52) & (v_c >= 45) & ((h_c <= 88) | (h_c >= 155)))
    return (float(plant_px) / float(obj_px)) >= 0.45


def _run_smart_hybrid(img_bytes: bytes, kernel_size: int, mode: str) -> dict[str, Any]:
    cv_res = analyzer.processor.analyze(img_bytes, kernel_size=kernel_size, mode=mode, include_images=True)
    cnn = analyzer.predict_cnn(cv_res["stages_bgr"]["original"])
    cnn_low = cnn["cnn_available"] and (
        cnn["cnn_label"] == "Bitki Dışı" or float(cnn["cnn_confidence"] or 0) < 60.0
    )

    if cnn_low and not _opencv_confirms_plant(cv_res):
        return _format_report(
            {
                "is_valid_plant": False,
                "mode": cv_res["mode"],
                "damage_percentage": None,
                "severity_class": "Belirsiz",
                "warning": "Geçerli yaprak veya meyve doğrulanamadı. Lütfen nesneyi merkeze alarak net bir fotoğraf yükleyin.",
                **cnn,
            }
        )

    out = _format_report({"is_valid_plant": True, "warning": None, **cv_res, **cnn})
    if cnn_low:
        note = "CNN güveni düşük (farklı tür/çekim açısı); ölçüm OpenCV ile tamamlandı."
        out["warning"] = note
        out["advisory_note"] = f"{out.get('advisory_note', '')} ({note})".strip()
    return out


@app.post("/analyze")
async def analyze_image(
    file: UploadFile = File(...),
    kernel_size: int = Form(5),
    mode: str = Form("leaf"),
) -> dict[str, Any]:
    k, m = _validate_params(kernel_size, mode)
    img_bytes = await _read_upload(file)
    try:
        return _run_smart_hybrid(img_bytes, k, m)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/analyze-multi")
async def analyze_multi_view(
    front_file: UploadFile = File(...),
    back_file: UploadFile = File(...),
    kernel_size: int = Form(5),
    mode: str = Form("leaf"),
) -> dict[str, Any]:
    k, m = _validate_params(kernel_size, mode)
    front_bytes = await _read_upload(front_file)
    back_bytes = await _read_upload(back_file)
    try:
        front = _run_smart_hybrid(front_bytes, k, m)
        back = _run_smart_hybrid(back_bytes, k, m)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    valid_dmgs = [v["damage_percentage"] for v in (front, back) if v.get("damage_percentage") is not None]
    if not valid_dmgs:
        return {**front, "multi_view": True, "views": {"front": front, "back": back}}

    avg_dmg = round(sum(valid_dmgs) / len(valid_dmgs), 2)
    sev, base_note = SERAImageProcessor.classify_severity(avg_dmg)
    probs = [v["cnn_disease_probability"] for v in (front, back) if v.get("cnn_disease_probability") is not None]
    return {
        "is_valid_plant": True,
        "multi_view": True,
        "mode": m,
        "kernel_size": k,
        "object_count": int(front.get("object_count", 0)) + int(back.get("object_count", 0)),
        "damage_percentage": avg_dmg,
        "clean_percentage": round(100.0 - avg_dmg, 2),
        "lesion_count": int(front.get("lesion_count", 0)) + int(back.get("lesion_count", 0)),
        "largest_lesion_ratio": max(float(front.get("largest_lesion_ratio", 0)), float(back.get("largest_lesion_ratio", 0))),
        "severity_class": sev,
        "advisory_note": f"Ön ve arka yüz ortalama hasarı %{avg_dmg:.1f}. {base_note}",
        "detected_type": front.get("detected_type") or back.get("detected_type") or "unknown",
        "suggested_mode": front.get("suggested_mode") or back.get("suggested_mode"),
        "mode_warning": front.get("mode_warning") or back.get("mode_warning"),
        "processing_time_ms": round(float(front.get("processing_time_ms", 0)) + float(back.get("processing_time_ms", 0)), 2),
        "cnn_available": front.get("cnn_available", False),
        "cnn_disease_probability": round(sum(probs) / len(probs), 2) if probs else None,
        "cnn_training_source": front.get("cnn_training_source"),
        "images": front.get("images", {}),
        "views": {"front": front, "back": back},
    }


@app.post("/analyze-frame")
async def analyze_live_frame(
    file: UploadFile = File(...),
    kernel_size: int = Form(5),
    mode: str = Form("leaf"),
) -> dict[str, Any]:
    k, m = _validate_params(kernel_size, mode)
    img_bytes = await _read_upload(file)
    try:
        cv_res = analyzer.processor.analyze(img_bytes, kernel_size=k, mode=m, include_images=False)
        return {
            "mode": cv_res["mode"],
            "detected_type": cv_res.get("detected_type", "unknown"),
            "object_detected": cv_res["object_detected"],
            "object_count": cv_res["object_count"],
            "bboxes": cv_res["bboxes"],
            "damage_percentage": cv_res["damage_percentage"],
            "severity_class": cv_res["severity_class"],
            "lesion_count": cv_res["lesion_count"],
            "processing_time_ms": cv_res["processing_time_ms"],
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


DOCS_IMAGES_DIR = Path(__file__).resolve().parent.parent / "docs" / "images"
if DOCS_IMAGES_DIR.is_dir():
    app.mount("/docs/images", StaticFiles(directory=str(DOCS_IMAGES_DIR)), name="docs_images")

FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if FRONTEND_DIST.is_dir():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
