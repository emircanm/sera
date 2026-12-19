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
        h, w = bgr.shape[:2]
        if max(h, w) > self.max_dimension:
            scale = self.max_dimension / float(max(h, w))
            bgr = cv2.resize(bgr, (int(round(w * scale)), int(round(h * scale))), interpolation=cv2.INTER_AREA)
        # LAB L kanalında CLAHE renk tonunu bozmadan aydınlatmayı dengeler
        l_ch, a_ch, b_ch = cv2.split(cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB))
        l_eq = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(l_ch)
        clahe_bgr = cv2.cvtColor(cv2.merge((l_eq, a_ch, b_ch)), cv2.COLOR_LAB2BGR)
        return bgr, cv2.GaussianBlur(clahe_bgr, (5, 5), 0)

    def adim_2_nesne_izolasyonu(self, bgr_blur: np.ndarray) -> tuple[np.ndarray, int]:
        h_c, s_c, _ = cv2.split(cv2.cvtColor(bgr_blur, cv2.COLOR_BGR2HSV))
        l_c, _, _ = cv2.split(cv2.cvtColor(bgr_blur, cv2.COLOR_BGR2LAB))
        ih, iw = bgr_blur.shape[:2]
        # Mavi gökyüzünü, nötr zemini (S<38) ve derin gölge boşluklarını (L<45) dışla
        fg = ((s_c >= 38) & (l_c >= 45) & ((h_c <= 88) | (h_c >= 155))).astype(np.uint8) * 255
        fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
        fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))

        # Yalnızca yaprak/meyve içindeki küçük koyu leke deliklerini (<%1 alan) kapat
        n_h, h_lbls, h_stats, _ = cv2.connectedComponentsWithStats(cv2.bitwise_not(fg))
        for i in range(1, n_h):
            x, y, bw, bh, area = h_stats[i]
            if x > 0 and y > 0 and (x + bw < iw) and (y + bh < ih) and area <= int(ih * iw * 0.01):
                fg[h_lbls == i] = 255

        # Köşe/kenar gölgelerini ve küçük artıkları ele; merkeze yakın ana nesne konturunu izole et
        n_o, o_lbls, o_stats, _ = cv2.connectedComponentsWithStats(fg)
        cy0, cy1, cx0, cx1 = int(ih * 0.25), int(ih * 0.75), int(iw * 0.25), int(iw * 0.75)
        central = []
        for i in range(1, n_o):
            area = int(o_stats[i, cv2.CC_STAT_AREA])
            if area >= int(ih * iw * 0.025) and np.any(o_lbls[cy0:cy1, cx0:cx1] == i):
                central.append((area, i))
        if central:
            max_area = max(a for a, _ in central)
            keep = [i for a, i in central if a >= max_area * 0.20]
        else:
            valid = [(int(o_stats[i, cv2.CC_STAT_AREA]), i) for i in range(1, n_o) if o_stats[i, cv2.CC_STAT_AREA] >= int(ih * iw * 0.03)]
            keep = [max(valid)[1]] if valid else []
        return (np.isin(o_lbls, keep).astype(np.uint8) * 255), len(keep)

    def adim_3_hasar_maskesi(self, bgr_blur: np.ndarray, nesne_mask: np.ndarray, mode: str) -> np.ndarray:
        _, s_c, v_c = cv2.split(cv2.cvtColor(bgr_blur, cv2.COLOR_BGR2HSV))
        l_c, a_c, b_c = cv2.split(cv2.cvtColor(bgr_blur, cv2.COLOR_BGR2LAB))
        l_i, a_i = l_c.astype(np.int16), a_c.astype(np.int16)
        l_blur = cv2.GaussianBlur(l_c, (31, 31), 0).astype(np.int16)
        a_blur = cv2.GaussianBlur(a_c, (31, 31), 0).astype(np.int16)
        glare = ((v_c > 180) & (s_c < 90)) | (l_c > 220)

        if mode == "fruit":
            obj = nesne_mask > 0
            med_l = float(np.median(l_c[obj])) if np.any(obj) else 130.0
            med_a = float(np.median(a_c[obj])) if np.any(obj) else 128.0
            # Kahverengi, zeytin-kahve ve grimsi-bej çürük iç dokuları + benek anomalileri
            brown_rot = (a_c >= max(125.0, med_a + 8.0)) & (l_c < med_l - 6.0) & (s_c < 165)
            olive_beige = (s_c < 90) & (l_c < med_l - 22.0) & (a_c >= 123) & (b_c >= 124)
            dark_bruise = (l_c < med_l - 28.0) & ((l_blur - l_i) > 14) & (s_c < 155)
            scab_spot = ((a_i - a_blur) > 8) & ((l_blur - l_i) > 6) & (s_c < 175)
            dmg = (brown_rot | olive_beige | dark_bruise | scab_spot) & (~glare)
        else:
            brown_necrosis = (a_c >= 127) & (l_c < 185) & (s_c < 215)
            beige_dry = (s_c < 68) & (l_c >= 75) & (l_c <= 178) & (a_c >= 122) & (b_c >= 126)
            dark_necrosis = ((l_blur - l_i) > 22) & (l_c < 88) & ((s_c < 115) | (a_c >= 118))
            dmg = (brown_necrosis | beige_dry | dark_necrosis) & (~glare)
        return (dmg.astype(np.uint8) * 255) & nesne_mask

    def adim_4_morfoloji(self, ham_hasar: np.ndarray, nesne_mask: np.ndarray, kernel_size: int) -> np.ndarray:
        open_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel_size, kernel_size))
        # Çürük içindeki küçük boşlukları doldurmak için kapatma çekirdeği bir kademe geniş tutulur
        close_size = max(kernel_size + 4, 9)
        close_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (close_size, close_size))
        opened = cv2.morphologyEx(ham_hasar, cv2.MORPH_OPEN, open_k)
        return cv2.morphologyEx(opened, cv2.MORPH_CLOSE, close_k) & nesne_mask

    @staticmethod
    def classify_severity(damage_pct: float) -> tuple[str, str]:
        if damage_pct < 3.0:
            return "Sağlıklı", "Belirgin doku hasarı gözlenmedi; rutin takip yeterlidir."
        if damage_pct < 8.0:
            return "Hafif Risk", f"Yüzeyin %{damage_pct:.1f}'inde erken evre leke tespit edildi; lokal izleme önerilir."
        if damage_pct < 20.0:
            return "Orta Risk", f"Yüzeyin %{damage_pct:.1f}'inde yaygın nekroz veya leke mevcut; erken müdahale önerilir."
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

    @staticmethod
    def _check_mode_mismatch(bgr_blur: np.ndarray, nesne_mask: np.ndarray, mode: str) -> tuple[str | None, str | None]:
        obj = nesne_mask > 0
        total = int(np.count_nonzero(obj))
        if total == 0:
            return None, None
        h_c = cv2.cvtColor(bgr_blur, cv2.COLOR_BGR2HSV)[:, :, 0]
        # Nesne maskesi içindeki yeşil piksel oranı (HSV H: 32-90)
        green_ratio = float(np.count_nonzero(obj & (h_c >= 32) & (h_c <= 90))) / float(total)
        if mode == "leaf" and green_ratio < 0.25:
            return "fruit", "Renkli meyve veya yumru yüzeyi algılandı; doğru ölçüm için Meyve Yüzeyi moduna geçin."
        if mode == "fruit" and green_ratio > 0.60:
            return "leaf", "Yeşil yaprak dokusu algılandı; doğru ölçüm için Yaprak moduna geçin."
        return None, None

    def analyze(self, source: ImageSource, kernel_size: int = 5, mode: str = "leaf", include_images: bool = True) -> dict[str, Any]:
        """5 aşamalı açıklanabilir OpenCV hattını sırayla çalıştırır."""
        k, m = self.validate_params(kernel_size, mode)
        t0 = time.perf_counter()
        raw_bgr = self.load_image(source)
        orijinal, bgr_blur = self.adim_1_on_isleme(raw_bgr)
        nesne_mask, obj_count = self.adim_2_nesne_izolasyonu(bgr_blur)
        suggested_mode, mode_warning = self._check_mode_mismatch(bgr_blur, nesne_mask, m) if obj_count > 0 else (None, None)
        ham_hasar = self.adim_3_hasar_maskesi(bgr_blur, nesne_mask, m) if obj_count > 0 else np.zeros_like(nesne_mask)
        hasar_mask = self.adim_4_morfoloji(ham_hasar, nesne_mask, k) if obj_count > 0 else ham_hasar
        result = self.adim_5_skor_ve_cizim(orijinal, nesne_mask, hasar_mask, m, k, obj_count, t0, include_images)
        result["suggested_mode"] = suggested_mode
        result["mode_warning"] = mode_warning
        if include_images:
            annotated = result.pop("annotated")
            result["stages_bgr"] = {"original": orijinal, "clahe": bgr_blur, "object_mask": nesne_mask, "damage_mask": hasar_mask, "annotated": annotated}
        return result
