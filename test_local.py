"""S.E.R.A. — Yerel OpenCV Örnek Veri Test Aracı."""

from __future__ import annotations

import argparse
from pathlib import Path

from backend.services.image_processor import SERAImageProcessor

VALID_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def infer_mode(path: Path) -> str:
    return "fruit" if "meyve" in path.stem.lower() else "leaf"


def main() -> None:
    parser = argparse.ArgumentParser(description="S.E.R.A. yerel görsel testi")
    parser.add_argument("--image", type=Path, help="Tekil görsel dosya yolu")
    parser.add_argument("--mode", choices=["leaf", "fruit"], help="Analiz modu")
    parser.add_argument("--kernel", type=int, default=5, choices=[3, 5, 7], help="Çekirdek boyutu")
    args = parser.parse_args()

    processor = SERAImageProcessor()
    samples_dir = Path(__file__).resolve().parent / "data" / "samples"
    targets = (
        [args.image]
        if args.image
        else sorted(p for p in samples_dir.iterdir() if p.is_file() and not p.name.startswith(".") and p.suffix.lower() in VALID_EXTS)
    )

    for img_path in targets:
        mode = args.mode or infer_mode(img_path)
        res = processor.analyze(img_path, kernel_size=args.kernel, mode=mode, include_images=False)
        print(f"{img_path.name:26s} | mod={mode:5s} | hasar=%{res['damage_percentage']:5.2f} ({res['severity_class']})")


if __name__ == "__main__":
    main()
