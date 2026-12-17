"""
S.E.R.A. — 1. Aşama Yerel CLI Test Aracı (Yaprak & Meyve Modu).

Kullanım:
    python test_local.py --demo
    python test_local.py --image sample_images/demo_lekeli_yaprak.png --mode leaf --kernel 5
    python test_local.py --image sample_images/demo_elma_ikili.png --mode fruit --kernel 5
"""

from __future__ import annotations

import argparse
from pathlib import Path

import cv2
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from backend.services.image_processor import SERAImageProcessor


def create_synthetic_leaf(diseased: bool = False, seed: int = 42, size: tuple[int, int] = (640, 480)) -> np.ndarray:
    """Yaprak modu demosu için gerçekçi yeşil yaprak (veya kloroz+kuru mantar+nekroz lekeli yaprak) üretir."""
    rng = np.random.default_rng(seed)
    w, h = size
    canvas = np.clip(240 + rng.integers(-5, 6, (h, w, 3)), 0, 255).astype(np.uint8)
    mask = np.zeros((h, w), dtype=np.uint8)
    cx, cy = w // 2, h // 2
    cv2.ellipse(mask, (cx, cy), (int(w * 0.28), int(h * 0.34)), -12, 0, 360, 255, -1)
    cv2.line(mask, (cx - 85, cy + 95), (cx - 165, cy + 175), 255, 14)

    leaf = np.clip(np.array([46, 138, 56]) + rng.integers(-11, 12, (h, w, 3)), 0, 255).astype(np.uint8)
    cv2.line(leaf, (cx - 155, cy + 165), (cx + 125, cy - 135), (72, 165, 82), 4)

    if diseased:
        # Kloroz sarısı, kahverengi nekroz ve kuru grimsi-beyaz mantar lekeleri
        for sx, sy, rx, ry in [(cx - 42, cy - 30, 52, 34), (cx + 48, cy + 18, 58, 36), (cx - 12, cy + 72, 42, 26)]:
            cv2.ellipse(leaf, (sx, sy), (rx, ry), 20, 0, 360, (34, 198, 216), -1)
            cv2.ellipse(leaf, (sx, sy), (int(rx * 0.7), int(ry * 0.7)), 20, 0, 360, (28, 62, 124), -1)
            cv2.ellipse(leaf, (sx, sy), (int(rx * 0.38), int(ry * 0.38)), 20, 0, 360, (175, 178, 172), -1)
        cv2.circle(leaf, (cx + 18, cy - 68), 11, (20, 24, 30), -1)

    m_f = cv2.GaussianBlur(mask, (5, 5), 0).astype(np.float32) / 255.0
    blended = leaf * m_f[:, :, None] + canvas * (1.0 - m_f[:, :, None])
    return np.clip(blended, 0, 255).astype(np.uint8)


def create_synthetic_apples(seed: int = 7, size: tuple[int, int] = (640, 480)) -> np.ndarray:
    """Meyve modu demosu için yan yana 1 sağlam kırmızı elma + 1 çürük lekeli kırmızı elma üretir."""
    rng = np.random.default_rng(seed)
    w, h = size
    canvas = np.clip(242 + rng.integers(-4, 5, (h, w, 3)), 0, 255).astype(np.uint8)
    mask = np.zeros((h, w), dtype=np.uint8)
    left_c, right_c, rad = (int(w * 0.30), int(h * 0.52)), (int(w * 0.70), int(h * 0.52)), 108
    cv2.circle(mask, left_c, rad, 255, -1)
    cv2.circle(mask, right_c, rad, 255, -1)

    # Sağlam parlak kırmızı elma rengi (BGR: düşük mavi/yeşil, yüksek kırmızı)
    apples = np.clip(np.array([38, 42, 188]) + rng.integers(-8, 9, (h, w, 3)), 0, 255).astype(np.uint8)
    # Sağdaki elmaya belirgin koyu çürük ve vuruk odakları ekle
    cv2.ellipse(apples, (right_c[0] - 20, right_c[1] + 15), (34, 24), -15, 0, 360, (24, 32, 62), -1)
    cv2.circle(apples, (right_c[0] + 35, right_c[1] - 28), 16, (18, 22, 42), -1)

    m_f = cv2.GaussianBlur(mask, (5, 5), 0).astype(np.float32) / 255.0
    blended = apples * m_f[:, :, None] + canvas * (1.0 - m_f[:, :, None])
    return np.clip(blended, 0, 255).astype(np.uint8)


def save_report(result: dict, output_path: Path) -> None:
    stages = result["stages_bgr"]
    panels = [
        ("1. Orijinal", cv2.cvtColor(stages["original"], cv2.COLOR_BGR2RGB), None),
        ("2. LAB CLAHE", cv2.cvtColor(stages["clahe"], cv2.COLOR_BGR2RGB), None),
        (f"3. Nesne ({result['object_count']} adet)", stages["object_mask"], "gray"),
        ("4. Hasar Maskesi", stages["damage_mask"], "inferno"),
        (f"5. Sonuç (%{result['damage_percentage']} | {result['severity_class']})", cv2.cvtColor(stages["annotated"], cv2.COLOR_BGR2RGB), None),
    ]
    fig, axes = plt.subplots(1, 5, figsize=(21, 4.5), dpi=135)
    fig.patch.set_facecolor("#F6F7F4")
    for ax, (title, img, cmap) in zip(axes, panels):
        ax.imshow(img, cmap=cmap)
        ax.set_title(title, color="#111815", fontsize=10.5, fontweight="bold", pad=6)
        ax.axis("off")
    fig.suptitle(
        f"S.E.R.A. 5 Aşamalı Analiz ({result['mode'].upper()}) — Çekirdek: {result['kernel_size']}x{result['kernel_size']} | "
        f"Küme: {result['lesion_count']} | Süre: {result['processing_time_ms']} ms",
        color="#155E3D",
        fontsize=12.5,
        fontweight="bold",
        y=0.98,
    )
    plt.tight_layout(rect=[0, 0, 1, 0.92])
    output_path.parent.mkdir(parents=True, exist_ok=True)
    plt.savefig(output_path, facecolor=fig.get_facecolor(), bbox_inches="tight")
    plt.close(fig)


def print_summary(title: str, res: dict) -> None:
    print(f"\n=== {title} (mode={res['mode']}) ===")
    print(f"Tespit Edilen Nesne : {res['object_count']} adet ({res['total_object_pixels']} px)")
    print(f"Hasar / Temiz Oranı : %{res['damage_percentage']:.2f} / %{res['clean_percentage']:.2f}")
    print(f"Ana Leke Kümesi     : {res['lesion_count']} (En büyük: %{res['largest_lesion_ratio']:.2f})")
    print(f"Risk Sınıfı         : {res['severity_class']}")
    print(f"İşlem Süresi        : {res['processing_time_ms']} ms")
    print(f"Yorum               : {res['advisory_note']}")


def main() -> None:
    parser = argparse.ArgumentParser(description="S.E.R.A. 1. Aşama OpenCV CLI Testi")
    parser.add_argument("--image", type=str, help="Analiz edilecek görsel yolu")
    parser.add_argument("--mode", type=str, default="leaf", choices=["leaf", "fruit"], help="Analiz modu: leaf veya fruit")
    parser.add_argument("--kernel", type=int, default=5, choices=[3, 5, 7], help="Morfolojik çekirdek boyutu")
    parser.add_argument("--demo", action="store_true", help="Örnek yaprak ve meyve görselleriyle uçtan uca demo çalıştır")
    args = parser.parse_args()

    proc = SERAImageProcessor()
    out_dir = Path("outputs")

    if args.demo or not args.image:
        sample_dir = Path("sample_images")
        sample_dir.mkdir(parents=True, exist_ok=True)
        p_healthy = sample_dir / "demo_saglikli_yaprak.png"
        p_diseased = sample_dir / "demo_lekeli_yaprak.png"
        p_apples = sample_dir / "demo_elma_ikili.png"

        cv2.imwrite(str(p_healthy), create_synthetic_leaf(diseased=False, seed=11))
        cv2.imwrite(str(p_diseased), create_synthetic_leaf(diseased=True, seed=42))
        cv2.imwrite(str(p_apples), create_synthetic_apples(seed=7))

        r_healthy = proc.analyze(p_healthy, kernel_size=args.kernel, mode="leaf")
        r_diseased = proc.analyze(p_diseased, kernel_size=args.kernel, mode="leaf")
        r_apples = proc.analyze(p_apples, kernel_size=args.kernel, mode="fruit")

        print_summary("Demo Sağlıklı Yaprak", r_healthy)
        print_summary("Demo Lekeli Yaprak", r_diseased)
        print_summary("Demo İkili Kırmızı Elma (1 Sağlam + 1 Çürük)", r_apples)

        save_report(r_diseased, out_dir / "analiz_raporu.png")
        save_report(r_apples, out_dir / "analiz_raporu_meyve.png")
        print(f"\n[OK] Raporlar kaydedildi: {(out_dir / 'analiz_raporu.png').resolve()}")
    else:
        res = proc.analyze(args.image, kernel_size=args.kernel, mode=args.mode)
        print_summary(f"Görsel Analizi ({args.image})", res)
        save_report(res, out_dir / "analiz_raporu.png")
        print(f"\n[OK] Rapor kaydedildi: {(out_dir / 'analiz_raporu.png').resolve()}")


if __name__ == "__main__":
    main()
