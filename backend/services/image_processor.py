"""S.E.R.A. — Açıklanabilir 5 Aşamalı OpenCV Görüntü İşleme Motoru (v2)."""

from __future__ import annotations

import base64
import time
from pathlib import Path
from typing import Any, Union

import cv2
import numpy as np

ImageSource = Union[str, Path, bytes, bytearray, np.ndarray]


class SERAImageProcessor:
    """Yaprak ('leaf') ve meyve ('fruit') görüntülerinde 5 adımlı hasar segmentasyonu yapar."""

    VALID_KERNELS = (3, 5, 7)
    VALID_MODES = ("leaf", "fruit")

    def __init__(self, max_dimension: int = 800, min_cluster_area: int = 45) -> None:
        self.max_dimension = max_dimension
        self.min_cluster_area = min_cluster_area

    @classmethod
    def validate_params(cls, kernel_size: int, mode: str) -> tuple[int, str]:
        if not isinstance(kernel_size, int) or kernel_size not in cls.VALID_KERNELS:
            raise ValueError(f"Çekirdek boyutu yalnızca {cls.VALID_KERNELS} değerlerinden biri olabilir.")
        clean_mode = (mode or "leaf").strip().lower()
        if clean_mode not in cls.VALID_MODES:
            raise ValueError(f"Geçersiz analiz modu: '{mode}'. 'leaf' veya 'fruit' seçilmelidir.")
        return kernel_size, clean_mode

    def load_image(self, source: ImageSource) -> np.ndarray:
        """Dosya yolu, byte verisi veya NumPy dizisini BGR formatında okur."""
        img: np.ndarray | None = None
        if isinstance(source, np.ndarray) and source.ndim == 3 and source.shape[2] >= 3:
            img = source[:, :, :3].copy()
        elif isinstance(source, (bytes, bytearray)) and len(source) > 0:
            img = cv2.imdecode(np.frombuffer(source, dtype=np.uint8), cv2.IMREAD_COLOR)
        elif isinstance(source, (str, Path)):
            path = Path(source)
            if not path.is_file():
                raise ValueError(f"Görüntü dosyası bulunamadı: '{path}'.")
            img = cv2.imdecode(np.fromfile(str(path), dtype=np.uint8), cv2.IMREAD_COLOR)
        if img is None or img.shape[0] < 16 or img.shape[1] < 16:
            raise ValueError("Görüntü okunamadı veya geçersiz biçimde. Lütfen JPG, PNG veya WEBP kullanın.")
        return img

    def adim_1_on_isleme(self, bgr: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Adım 1: Oranlı boyutlandırma (maks. 800px) + LAB L-kanalı CLAHE + GaussianBlur."""
        h, w = bgr.shape[:2]
        if max(h, w) > self.max_dimension:
            scale = self.max_dimension / float(max(h, w))
            bgr = cv2.resize(bgr, (int(round(w * scale)), int(round(h * scale))), interpolation=cv2.INTER_AREA)

        # Yalnızca LAB parlaklık (L) kanalına CLAHE uygulayarak renk tonlarını bozmadan ışığı dengeleriz.
        l_ch, a_ch, b_ch = cv2.split(cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB))
        l_eq = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8)).apply(l_ch)
        clahe_bgr = cv2.cvtColor(cv2.merge((l_eq, a_ch, b_ch)), cv2.COLOR_LAB2BGR)
        # (5, 5) GaussianBlur yüksek frekanslı kamera parazitini yumuşatır.
        return bgr, cv2.GaussianBlur(clahe_bgr, (5, 5), 0)

    def adim_2_nesne_izolasyonu(self, bgr_blur: np.ndarray) -> tuple[np.ndarray, int]:
        """Adım 2: Nötr arka planı eler ve görüntü alanının %3'ünden büyük TÜM nesneleri maskeler."""
        hsv = cv2.cvtColor(bgr_blur, cv2.COLOR_BGR2HSV)
        # Düşük doygunluklu beyaz/gri/siyah zeminleri eleyerek renkli ön plan nesnelerini ayırırız.
        fg = cv2.inRange(hsv, np.array([0, 30, 28], np.uint8), np.array([179, 255, 255], np.uint8))
        fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))

        contours, _ = cv2.findContours(fg, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        min_area = bgr_blur.shape[0] * bgr_blur.shape[1] * 0.03  # %3 eşiği: yan yana 2+ nesne korunur
        nesne_mask = np.zeros(bgr_blur.shape[:2], dtype=np.uint8)
        valid_contours = [c for c in contours if cv2.contourArea(c) >= min_area]

        for cnt in valid_contours:
            cv2.drawContours(nesne_mask, [cnt], -1, 255, thickness=cv2.FILLED)
        return nesne_mask, len(valid_contours)

    def adim_3_hasar_maskesi(self, bgr_blur: np.ndarray, nesne_mask: np.ndarray, mode: str) -> np.ndarray:
        """Adım 3: 'leaf' (LAB+HSV nekroz/kloroz/kuru mantar) veya 'fruit' (medyan parlaklık anomalisi)."""
        hsv = cv2.cvtColor(bgr_blur, cv2.COLOR_BGR2HSV)
        lab = cv2.cvtColor(bgr_blur, cv2.COLOR_BGR2LAB)
        l_ch, a_ch, _ = cv2.split(lab)

        if mode == "fruit":
            # Kırmızı/sarı/yeşil sağlam meyve kabuğu leke sayılmaz; her meyve kendi medyan parlaklığıyla kıyaslanır.
            hasar = np.zeros_like(nesne_mask)
            l_local_mean = cv2.GaussianBlur(l_ch, (41, 41), 0).astype(np.int16)
            l_int = l_ch.astype(np.int16)
            num_labels, labels = cv2.connectedComponents(nesne_mask)
            for lbl in range(1, num_labels):
                comp = labels == lbl
                vals = l_ch[comp]
                if vals.size < 200:
                    continue
                med_l, std_l = float(np.median(vals)), float(np.std(vals))
                dark_anom = comp & (l_int < med_l - max(32.0, 1.45 * std_l))
                local_dip = comp & ((l_local_mean - l_int) > 22) & (l_int < med_l - 12.0)
                hasar[dark_anom | local_dip] = 255
            return cv2.bitwise_and(hasar, nesne_mask)

        # 'leaf' modu: Kahverengi/siyah çürük + sararma (kloroz) + kuru grimsi-beyaz mantar lekeleri
        brown_lo = cv2.inRange(hsv, np.array([0, 35, 20], np.uint8), np.array([17, 255, 210], np.uint8))
        brown_hi = cv2.inRange(hsv, np.array([165, 35, 20], np.uint8), np.array([179, 255, 210], np.uint8))
        dark_rot = cv2.inRange(hsv, np.array([0, 0, 0], np.uint8), np.array([179, 255, 58], np.uint8))
        lab_red_shift = (a_ch >= 134).astype(np.uint8) * 255  # Yeşilden kahverengi/kırmızıya kayan nekroz
        chlorosis = cv2.inRange(hsv, np.array([18, 42, 65], np.uint8), np.array([34, 255, 255], np.uint8))
        # Kuru grimsi-beyaz mantar dokusu (S < 65, V <= 235 ile parlak ışık yansıması hariç tutulur)
        dry_fungal = cv2.inRange(hsv, np.array([0, 0, 60], np.uint8), np.array([179, 64, 235], np.uint8))

        raw = brown_lo | brown_hi | dark_rot | lab_red_shift | chlorosis | dry_fungal
        return cv2.bitwise_and(raw, nesne_mask)

    def adim_4_morfoloji(self, ham_hasar: np.ndarray, nesne_mask: np.ndarray, kernel_size: int) -> np.ndarray:
        """Adım 4: Önce Opening (küçük parazit temizliği), sonra Closing (leke bütünlüğü)."""
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel_size, kernel_size))
        opened = cv2.morphologyEx(ham_hasar, cv2.MORPH_OPEN, kernel)
        closed = cv2.morphologyEx(opened, cv2.MORPH_CLOSE, kernel)
        return cv2.bitwise_and(closed, nesne_mask)

    @staticmethod
    def classify_severity(damage_pct: float) -> tuple[str, str]:
        if damage_pct < 3.0:
            return "Sağlıklı", "Belirgin doku hasarı gözlenmedi; rutin takip yeterlidir."
        if damage_pct < 12.0:
            return "Hafif Risk", f"Yüzeyin %{damage_pct:.1f}'inde erken evre leke tespit edildi; lokal izleme önerilir."
        if damage_pct < 28.0:
            return "Orta Risk", f"Yüzeyin %{damage_pct:.1f}'inde yaygın nekroz/leke mevcut; erken müdahale önerilir."
        return "Yüksek Risk", f"Yüzeyin %{damage_pct:.1f}'inde ileri düzey hasar tespit edildi; izolasyon ve acil müdahale gerekir."

    def adim_5_skor_ve_cizim(
        self, orijinal: np.ndarray, nesne_mask: np.ndarray, hasar_mask: np.ndarray,
        mode: str, kernel_size: int, object_count: int, t0: float, include_images: bool,
    ) -> dict[str, Any]:
        """Adım 5: Yarı saydam ısı/kontur katmanı, en fazla 8-10 ana leke kümesi ve metrik hesabı."""
        h, w = orijinal.shape[:2]
        total_px = int(cv2.countNonZero(nesne_mask))
        damaged_px = int(cv2.countNonZero(hasar_mask)) if total_px > 0 else 0
        healthy_px = max(0, total_px - damaged_px)
        damage_pct = round((damaged_px / float(total_px)) * 100.0, 2) if total_px > 0 else 0.0
        severity_class, advisory_note = self.classify_severity(damage_pct)

        # Yakın lekeleri gruplayarak 90 üst üste küçük kutu karmaşasını önler, en büyük 10 ana kümeyi seçeriz.
        cluster_mask = cv2.dilate(hasar_mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11)))
        raw_cnts, _ = cv2.findContours(cluster_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        clusters = sorted(
            [c for c in raw_cnts if cv2.contourArea(c) >= self.min_cluster_area],
            key=cv2.contourArea, reverse=True,
        )[:10]

        bboxes: list[dict[str, Any]] = []
        largest_ratio = 0.0
        annotated = orijinal.copy()

        if include_images and total_px > 0:
            obj_cnts, _ = cv2.findContours(nesne_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            cv2.drawContours(annotated, obj_cnts, -1, (61, 94, 21), 2)
            # Hasarlı piksellerin üzerine yarı saydam kızıl ısı katmanı (alpha=0.35) ve temiz kontur
            overlay = annotated.copy()
            overlay[hasar_mask > 0] = (38, 38, 215)
            annotated = cv2.addWeighted(overlay, 0.35, annotated, 0.65, 0)
            dmg_cnts, _ = cv2.findContours(hasar_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            cv2.drawContours(annotated, dmg_cnts, -1, (35, 35, 195), 1)

        for idx, cnt in enumerate(clusters, start=1):
            x, y, bw, bh = cv2.boundingRect(cnt)
            real_area = int(cv2.countNonZero(hasar_mask[y : y + bh, x : x + bw]))
            ratio = (real_area / float(total_px)) * 100.0 if total_px > 0 else 0.0
            largest_ratio = max(largest_ratio, ratio)
            sev = "high" if ratio >= 4.0 else ("medium" if ratio >= 1.2 else "low")
            bboxes.append({"id": idx, "x": round(x / w, 4), "y": round(y / h, 4), "w": round(bw / w, 4), "h": round(bh / h, 4), "severity": sev})

            # Görsel okunabilirliği için yalnızca en büyük ilk 8 bölgeye ince çerçeve ve #numara çizilir
            if include_images and idx <= 8:
                color = (38, 38, 210) if sev == "high" else (20, 125, 220)
                cv2.rectangle(annotated, (x, y), (x + bw, y + bh), color, 1, cv2.LINE_AA)
                cv2.rectangle(annotated, (x, max(0, y - 18)), (x + 28, y), color, -1)
                cv2.putText(annotated, f"#{idx}", (x + 4, max(13, y - 5)), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (255, 255, 255), 1, cv2.LINE_AA)

        return {
            "mode": mode, "object_detected": total_px > 0, "object_count": object_count,
            "kernel_size": kernel_size, "total_object_pixels": total_px,
            "healthy_pixels": healthy_px, "damaged_pixels": damaged_px,
            "damage_percentage": damage_pct, "clean_percentage": round(100.0 - damage_pct, 2) if total_px > 0 else 0.0,
            "lesion_count": len(bboxes), "largest_lesion_ratio": round(largest_ratio, 2),
            "severity_class": severity_class,
            "advisory_note": advisory_note if total_px > 0 else "Görüntüde belirgin bir yaprak veya meyve tespit edilemedi.",
            "processing_time_ms": round((time.perf_counter() - t0) * 1000.0, 2),
            "bboxes": bboxes, **({"annotated": annotated} if include_images else {}),
        }

    @staticmethod
    def encode_image_base64(image: np.ndarray) -> str:
        ok, buf = cv2.imencode(".png", image)
        if not ok:
            raise ValueError("Görüntü PNG olarak kodlanamadı.")
        return "data:image/png;base64," + base64.b64encode(buf.tobytes()).decode("ascii")

    def analyze(self, source: ImageSource, kernel_size: int = 5, mode: str = "leaf", include_images: bool = True) -> dict[str, Any]:
        """5 aşamalı açıklanabilir OpenCV hattını sırayla çalıştırır."""
        k, m = self.validate_params(kernel_size, mode)
        t0 = time.perf_counter()
        raw_bgr = self.load_image(source)
        orijinal, bgr_blur = self.adim_1_on_isleme(raw_bgr)
        nesne_mask, obj_count = self.adim_2_nesne_izolasyonu(bgr_blur)
        ham_hasar = self.adim_3_hasar_maskesi(bgr_blur, nesne_mask, m) if obj_count > 0 else np.zeros_like(nesne_mask)
        hasar_mask = self.adim_4_morfoloji(ham_hasar, nesne_mask, k) if obj_count > 0 else ham_hasar
        result = self.adim_5_skor_ve_cizim(orijinal, nesne_mask, hasar_mask, m, k, obj_count, t0, include_images)
        if include_images:
            annotated = result.pop("annotated")
            result["stages_bgr"] = {"original": orijinal, "clahe": bgr_blur, "object_mask": nesne_mask, "damage_mask": hasar_mask, "annotated": annotated}
        return result
