"""S.E.R.A. — Çevrimdışı MobileNetV2 ve OpenCV Hibrit Analiz Servisi."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

import cv2
import numpy as np

from backend.services.image_processor import ImageSource, SERAImageProcessor

try:
    import tensorflow as tf
except ImportError:
    tf = None  # type: ignore[assignment]


class SERAHybridAnalyzer:
    """Yerel MobileNetV2 modeliyle bitki doğrulaması yapan ve OpenCV hasar hesabıyla birleştiren servis."""

    IMG_SIZE = (160, 160)
    CLASS_NAMES = ("Sağlıklı", "Hastalıklı", "Bitki Dışı")
    MIN_CONFIDENCE = 0.60

    def __init__(self, model_path: Path | None = None) -> None:
        self.processor = SERAImageProcessor()
        default_path = Path(__file__).resolve().parents[2] / "models" / "sera_cnn.keras"
        self.model_path = Path(model_path) if model_path else default_path
        self.model = self._load_local_model()

    def _load_local_model(self) -> Any | None:
        # İnternet bağlantısı gerektirmeden yalnızca yerel .keras dosyasını yükler
        if tf is None or not self.model_path.is_file():
            return None
        return tf.keras.models.load_model(self.model_path, compile=False)

    def predict_cnn(self, bgr: np.ndarray) -> dict[str, Any]:
        if self.model is None:
            return {"cnn_available": False, "cnn_label": None, "cnn_confidence": None, "disease_probability": None}
        rgb = cv2.cvtColor(cv2.resize(bgr, self.IMG_SIZE, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
        probs = self.model.predict(np.expand_dims(rgb.astype(np.float32), axis=0), verbose=0)[0]
        idx = int(np.argmax(probs))
        return {
            "cnn_available": True,
            "cnn_label": self.CLASS_NAMES[idx],
            "cnn_confidence": round(float(probs[idx]) * 100.0, 2),
            "disease_probability": round(float(probs[1]) * 100.0, 2),
        }

    def analyze(self, source: ImageSource, kernel_size: int = 5, mode: str = "leaf", include_images: bool = False) -> dict[str, Any]:
        cv_res = self.processor.analyze(source, kernel_size=kernel_size, mode=mode, include_images=include_images)
        bgr = cv_res["stages_bgr"]["original"] if "stages_bgr" in cv_res else self.processor.load_image(source)
        cnn = self.predict_cnn(bgr)

        # Bitki dışı görselde veya düşük CNN güven skorunda rastgele hasar yüzdesi yerine net uyarı döndür
        low_conf = cnn["cnn_available"] and (cnn["cnn_confidence"] < self.MIN_CONFIDENCE * 100.0)
        non_plant = (not cv_res["object_detected"]) or (cnn["cnn_label"] == "Bitki Dışı")
        if non_plant or low_conf:
            reason = "bitki dışı içerik" if non_plant else f"düşük güven skoru (%{cnn['cnn_confidence']})"
            return {
                "is_valid_plant": False,
                "mode": cv_res["mode"],
                "detected_type": cv_res.get("detected_type", "unknown"),
                "suggested_mode": None,
                "mode_warning": None,
                "damage_percentage": None,
                "severity_class": "Belirsiz",
                "warning": f"Geçerli yaprak veya meyve doğrulanamadı ({reason}). Lütfen nesneyi merkeze alarak net bir fotoğraf yükleyin.",
                **cnn,
            }

        return {
            "is_valid_plant": True,
            "warning": None,
            **cv_res,
            **cnn,
        }
