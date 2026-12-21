"""S.E.R.A. — Açıklanabilir 5 Aşamalı OpenCV Görüntü İşleme Motoru (v2)."""

from __future__ import annotations

import base64
import time
from pathlib import Path
from typing import Any, Union

import cv2
import numpy as np

ImageSource = Union[str, Path, bytes, bytearray, np.ndarray]


def detect_dominant_type(image_bgr: np.ndarray, object_mask: np.ndarray) -> str:
    """Nesne maskesi içindeki canlı HSV renk dağılımından baskın türü ('leaf', 'fruit', 'unknown') belirler."""
    obj = object_mask > 0
    total = int(np.count_nonzero(obj))
    if total == 0:
        return "unknown"
    h_c, s_c, v_c = cv2.split(cv2.cvtColor(image_bgr, cv2.COLOR_BGR2HSV))
    # Canlı botanik yeşil veya yüksek doygunluklu (S>=95) meyve tonu en az %28 olmalıdır
    green_px = int(np.count_nonzero(obj & (h_c >= 32) & (h_c <= 90) & (s_c >= 50) & (v_c >= 40)))
    fruit_px = int(np.count_nonzero(obj & ((h_c <= 30) | (h_c >= 158)) & (s_c >= 95) & (v_c >= 45)))
    green_ratio = green_px / float(total)
    fruit_ratio = fruit_px / float(total)
    if max(green_ratio, fruit_ratio) < 0.28:
        return "unknown"
    if green_ratio >= 0.45 and green_ratio > fruit_ratio * 1.35:
        return "leaf"
    if fruit_ratio >= 0.28 and fruit_ratio > green_ratio * 1.15:
        return "fruit"
    return "unknown"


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

    def adim_2_nesne_izolasyonu(self, bgr_blur: np.ndarray, mode: str = "leaf") -> tuple[np.ndarray, int]:
        h_c, s_c, v_c = cv2.split(cv2.cvtColor(bgr_blur, cv2.COLOR_BGR2HSV))
        l_c, a_c, b_c = cv2.split(cv2.cvtColor(bgr_blur, cv2.COLOR_BGR2LAB))
        _, cr_c, cb_c = cv2.split(cv2.cvtColor(bgr_blur, cv2.COLOR_BGR2YCrCb))
        ih, iw = bgr_blur.shape[:2]
        # Elde tutulan cisimlerde parmak/ten rengini çıkar (S<105 canlı meyveyi korur)
        skin_mask = (cr_c >= 133) & (cr_c <= 173) & (cb_c >= 77) & (cb_c <= 127) & (s_c < 105) & (v_c > 75)

        if mode == "fruit":
            # Akromatik ve sıcak renk yansımalı (color bounce) masa gölgesini ön plandan hariç tut
            l_f, a_f, b_f = l_c.astype(np.float32), a_c.astype(np.float32), b_c.astype(np.float32)
            chroma = np.hypot(a_f - 128.0, b_f - 128.0)
            sky = (h_c >= 90) & (h_c <= 150)
            achromatic_shadow = (l_c > 45) & (s_c < 44) & (chroma < 14.5)
            colored_fruit = ((s_c >= 42) & (chroma >= 11.5)) | (chroma >= 14.5)
            seed = colored_fruit & (l_c >= 36) & (~sky) & (~achromatic_shadow) & (~skin_mask)

            # Kenar arka plan rengi ve meyve çekirdek doygunluğu ile pembemsi-turuncu temas gölgesini ele
            bw_b = max(4, int(min(ih, iw) * 0.04))
            b_mask = np.zeros((ih, iw), dtype=bool)
            b_mask[:bw_b, :] = b_mask[-bw_b:, :] = b_mask[:, :bw_b] = b_mask[:, -bw_b:] = True
            bg_l, bg_a, bg_b = float(np.median(l_f[b_mask])), float(np.median(a_f[b_mask])), float(np.median(b_f[b_mask]))
            bg_s = float(np.median(s_c[b_mask]))
            bg_chroma = float(np.hypot(bg_a - 128.0, bg_b - 128.0))
            color_bounce = np.zeros((ih, iw), dtype=bool)
            if np.any(seed) and bg_chroma < 22.0 and bg_s < 55.0 and bg_l > 100.0:
                core_s = float(np.percentile(s_c[seed], 70))
                core_ch = float(np.percentile(chroma[seed], 70))
                bg_ab = np.hypot(a_f - bg_a, b_f - bg_b)
                bg_dist = np.hypot((l_f - bg_l) * 0.55, bg_ab)
                color_bounce = (
                    ((bg_dist < 30.0) & (s_c < 85))
                    | ((s_c < min(115.0, core_s * 0.58)) & (chroma < min(40.0, core_ch * 0.60)) & (l_c > 70) & (bg_ab < 42.0))
                )

            fg = (seed & (~color_bounce)).astype(np.uint8) * 255
            # İnce gölge ve arka plan köprülerini koparmak için eliptik Opening uygula
            fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
            fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
            cnts, _ = cv2.findContours(fg, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            min_fruit = ih * iw * 0.015
            cand_cnts = [c for c in cnts if cv2.contourArea(c) >= min_fruit and min(cv2.boundingRect(c)[2:]) >= 18]
            if cand_cnts:
                max_a = max(cv2.contourArea(c) for c in cand_cnts)
                valid_cnts = [c for c in cand_cnts if cv2.contourArea(c) >= max_a * 0.22]
            else:
                valid_cnts = []
            fruit_mask = np.zeros((ih, iw), dtype=np.uint8)
            if valid_cnts:
                cv2.drawContours(fruit_mask, valid_cnts, -1, 255, thickness=cv2.FILLED)
                bg_void = sky | ((l_c < 44) & (s_c < 85) & (a_c < 130)) | ((s_c < 26) & (l_c > 155))
                fruit_mask[bg_void] = 0
            return fruit_mask, len(valid_cnts)

        # Mavi gökyüzünü, nötr zemini (S<38), ten rengini ve derin gölge boşluklarını (L<45) dışla
        fg = ((s_c >= 38) & (l_c >= 45) & ((h_c <= 88) | (h_c >= 155)) & (~skin_mask)).astype(np.uint8) * 255
        fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
        fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))

        # Yalnızca yaprak içindeki küçük koyu leke deliklerini (<%1 alan) kapat
        n_h, h_lbls, h_stats, _ = cv2.connectedComponentsWithStats(cv2.bitwise_not(fg))
        for i in range(1, n_h):
            x, y, bw, bh, area = h_stats[i]
            if x > 0 and y > 0 and (x + bw < iw) and (y + bh < ih) and area <= int(ih * iw * 0.01):
                fg[h_lbls == i] = 255

        n_o, o_lbls, o_stats, _ = cv2.connectedComponentsWithStats(fg)
        cy0, cy1, cx0, cx1 = int(ih * 0.25), int(ih * 0.75), int(iw * 0.25), int(iw * 0.75)
        central = [
            (int(o_stats[i, cv2.CC_STAT_AREA]), i)
            for i in range(1, n_o)
            if int(o_stats[i, cv2.CC_STAT_AREA]) >= int(ih * iw * 0.025)
            and np.any(o_lbls[cy0:cy1, cx0:cx1] == i)
        ]
        if central:
            max_area = max(a for a, _ in central)
            keep = [i for a, i in central if a >= max_area * 0.20]
        else:
            valid = [(int(o_stats[i, cv2.CC_STAT_AREA]), i) for i in range(1, n_o) if o_stats[i, cv2.CC_STAT_AREA] >= int(ih * iw * 0.03)]
            keep = [max(valid)[1]] if valid else []
        return (np.isin(o_lbls, keep).astype(np.uint8) * 255), len(keep)

    def adim_3_hasar_maskesi(self, bgr_blur: np.ndarray, nesne_mask: np.ndarray, mode: str) -> np.ndarray:
        h_c, s_c, v_c = cv2.split(cv2.cvtColor(bgr_blur, cv2.COLOR_BGR2HSV))
        l_c, a_c, b_c = cv2.split(cv2.cvtColor(bgr_blur, cv2.COLOR_BGR2LAB))
        l_i, a_i = l_c.astype(np.int16), a_c.astype(np.int16)
        l_blur = cv2.GaussianBlur(l_c, (31, 31), 0).astype(np.int16)
        a_blur = cv2.GaussianBlur(a_c, (31, 31), 0).astype(np.int16)
        glare = ((v_c > 180) & (s_c < 90)) | (l_c > 220)

        if mode == "fruit":
            tot_px = int(cv2.countNonZero(nesne_mask))
            if tot_px == 0:
                return np.zeros_like(nesne_mask)
            # Alt kenar temas gölgesini ve ince sap sınırını dışlamak için ~%5 orantılı iç çeper erozyonu
            erode_sz = max(7, min(33, int(round(np.sqrt(float(tot_px)) * 0.05)))) | 1
            ic_yuzey = cv2.erode(nesne_mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (erode_sz, erode_sz)))
            if cv2.countNonZero(ic_yuzey) < 100:
                ic_yuzey = nesne_mask

            ic = ic_yuzey > 0
            l_f, a_f, b_f, s_f = l_c.astype(np.float32), a_c.astype(np.float32), b_c.astype(np.float32), s_c.astype(np.float32)
            chroma = np.hypot(a_f - 128.0, b_f - 128.0)
            l_med, a_med, b_med, s_med = float(np.median(l_f[ic])), float(np.median(a_f[ic])), float(np.median(b_f[ic])), float(np.median(s_f[ic]))
            core_s = float(np.percentile(s_f[ic], 70))
            # Gölgeye bağışık LAB kromatik sapma (delta_ab) ve doygunluk kaybı
            delta_ab = np.hypot(a_f - a_med, b_f - b_med)
            sat_drop = s_med - s_f

            specular = ((v_c > 182) & (s_c < 90)) | (l_c > 215)
            neutral_shadow = ((l_c > 85) & (s_c < 44) & (chroma < 15.0)) | ((l_c < 58) & (s_c < 42) & (chroma < 12.0))
            vivid_red_skin = ((h_c < 10) | (h_c > 168)) & (s_c >= 120) & (v_c >= 35)
            vivid_citrus_skin = (h_c >= 8) & (h_c <= 30) & (s_c >= 115) & (l_f >= l_med - 12.0)
            green_foliage = (h_c >= 34) & (h_c <= 88) & (a_c < 120) & (l_c >= 44)
            # Düşük pozlamada tüm meyvenin hasar sayılmaması için medyan parlaklık/doygunluk koşulu
            dark_or_pale = (l_f < l_med - 18.0) | (s_f < core_s * 0.78)

            surface_scratch = (delta_ab >= 18.0) & (sat_drop >= 30.0) & (a_c >= 121) & (l_c < 185)
            scab_spots = ((a_i - a_blur) > 8) & ((l_blur - l_i) > 6) & (s_c < 170) & dark_or_pale
            deep_rot = (l_f < l_med - 18.0) & (
                ((h_c >= 9) & (h_c <= 28) & (a_c >= 124) & (s_c < 168))
                | ((s_c < 92) & (a_c >= 122) & (b_c >= 122))
                | ((delta_ab >= 15.0) & (sat_drop >= 26.0) & (a_c >= 122))
            )
            dmg = (
                (surface_scratch | scab_spots | deep_rot)
                & (~specular) & (~neutral_shadow) & (~vivid_red_skin) & (~vivid_citrus_skin) & (~green_foliage)
            )
            return (dmg.astype(np.uint8) * 255) & ic_yuzey
        else:
            tot_px = int(cv2.countNonZero(nesne_mask))
            # Yaprak dış kenarındaki 3D kıvrım gölgesini elemek için hafif orantılı iç erozyon
            if tot_px > 0:
                e_sz = max(3, min(11, int(round(np.sqrt(float(tot_px)) * 0.02)))) | 1
                ic_yaprak = cv2.erode(nesne_mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (e_sz, e_sz)))
                if cv2.countNonZero(ic_yaprak) < 100:
                    ic_yaprak = nesne_mask
            else:
                ic_yaprak = nesne_mask
            chroma_l = np.hypot(a_c.astype(np.float32) - 128.0, b_c.astype(np.float32) - 128.0)
            dark_achromatic = (l_c < 58) & (s_c < 42) & (chroma_l < 12.0)
            # Koyu ve açık kahverengi nekroz, bej/saman kuru doku, sarı kloroz ve lokal koyu lekeler
            brown_necrosis = (a_c >= 123) & (l_c < 195) & (s_c < 225)
            yellow_chlorosis = (h_c >= 14) & (h_c <= 31) & (s_c >= 50) & (v_c >= 75) & (a_c >= 117)
            beige_dry = (s_c < 85) & (l_c >= 65) & (l_c <= 195) & (a_c >= 121) & (b_c >= 125)
            dark_necrosis = ((l_blur - l_i) > 20) & (l_c < 94) & ((s_c < 120) | (a_c >= 118))
            spot_halo = ((a_i - a_blur) > 10) & (a_c >= 119) & (l_c < 180)
            dmg = (brown_necrosis | yellow_chlorosis | beige_dry | dark_necrosis | spot_halo) & (~glare) & (~dark_achromatic)
            return (dmg.astype(np.uint8) * 255) & ic_yaprak

    def adim_4_morfoloji(self, ham_hasar: np.ndarray, nesne_mask: np.ndarray, kernel_size: int) -> np.ndarray:
        # Küçük benekleri 5x5 ve 7x7 modlarında silmemek için Opening 3x3 ince tutulur
        open_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
        close_size = max(kernel_size + 4, 7)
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

        min_box_ratio = 0.30 if mode == "fruit" else 0.0
        for cnt in clusters:
            x, y, bw, bh = cv2.boundingRect(cnt)
            real_area = int(cv2.countNonZero(hasar_mask[y : y + bh, x : x + bw]))
            ratio = (real_area / float(total_px)) * 100.0 if total_px > 0 else 0.0
            # Meyve yüzeyinin %0.30'undan küçük mikroskobik kabuk gözeneklerini kutulama
            if ratio < min_box_ratio:
                continue
            idx = len(bboxes) + 1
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
    def _build_mode_warning(detected_type: str, mode: str) -> tuple[str | None, str | None]:
        if mode == "leaf" and detected_type == "fruit":
            return "fruit", "Meyve yüzeyi algılandı; daha doğru ölçüm için Meyve Yüzey Moduna geçmeniz önerilir."
        if mode == "fruit" and detected_type == "leaf":
            return "leaf", "Yaprak dokusu algılandı; daha doğru ölçüm için Yaprak Hastalık Moduna geçmeniz önerilir."
        return None, None

    def analyze(self, source: ImageSource, kernel_size: int = 5, mode: str = "leaf", include_images: bool = True) -> dict[str, Any]:
        """5 aşamalı açıklanabilir OpenCV hattını sırayla çalıştırır."""
        k, m = self.validate_params(kernel_size, mode)
        t0 = time.perf_counter()
        raw_bgr = self.load_image(source)
        orijinal, bgr_blur = self.adim_1_on_isleme(raw_bgr)
        nesne_mask, obj_count = self.adim_2_nesne_izolasyonu(bgr_blur, mode=m)
        detected_type = detect_dominant_type(bgr_blur, nesne_mask) if obj_count > 0 else "unknown"
        suggested_mode, mode_warning = self._build_mode_warning(detected_type, m)
        ham_hasar = self.adim_3_hasar_maskesi(bgr_blur, nesne_mask, m) if obj_count > 0 else np.zeros_like(nesne_mask)
        hasar_mask = self.adim_4_morfoloji(ham_hasar, nesne_mask, k) if obj_count > 0 else ham_hasar
        result = self.adim_5_skor_ve_cizim(orijinal, nesne_mask, hasar_mask, m, k, obj_count, t0, include_images)
        result["detected_type"] = detected_type
        result["suggested_mode"] = suggested_mode
        result["mode_warning"] = mode_warning
        if include_images:
            annotated = result.pop("annotated")
            result["stages_bgr"] = {"original": orijinal, "clahe": bgr_blur, "object_mask": nesne_mask, "damage_mask": hasar_mask, "annotated": annotated}
        return result
