"""S.E.R.A. — Hafif MobileNetV2 Transfer Öğrenme Eğitim Modülü."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

import cv2
import numpy as np
from sklearn.model_selection import train_test_split
import tensorflow as tf
from tensorflow import keras
from tensorflow.keras import layers

IMG_SIZE = 160
CLASS_NAMES = ("Sağlıklı", "Hastalıklı", "Bitki Dışı")
VALID_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def augment_plant_crop(rgb: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    h, w = rgb.shape[:2]
    scale = float(rng.uniform(0.68, 1.0))
    ch, cw = max(32, int(h * scale)), max(32, int(w * scale))
    y0 = int(rng.integers(0, max(1, h - ch + 1)))
    x0 = int(rng.integers(0, max(1, w - cw + 1)))
    crop = cv2.resize(rgb[y0 : y0 + ch, x0 : x0 + cw], (IMG_SIZE, IMG_SIZE), interpolation=cv2.INTER_AREA)

    # Doğal renk geçişlerini tolere etmek için hafif ton (Hue), doygunluk ve parlaklık çoğaltması
    hsv = cv2.cvtColor(crop, cv2.COLOR_RGB2HSV).astype(np.int16)
    hsv[:, :, 0] = (hsv[:, :, 0] + int(rng.integers(-7, 8))) % 180
    hsv[:, :, 1] = np.clip(hsv[:, :, 1] * float(rng.uniform(0.85, 1.15)), 0, 255)
    hsv[:, :, 2] = np.clip(hsv[:, :, 2] * float(rng.uniform(0.85, 1.15)) + int(rng.integers(-12, 13)), 0, 255)
    out = cv2.cvtColor(hsv.astype(np.uint8), cv2.COLOR_HSV2RGB)
    return np.fliplr(out) if rng.random() < 0.5 else out


def make_non_plant_sample(rng: np.random.Generator) -> np.ndarray:
    # Masa, duvar, gökyüzü, geometrik obje ve dokulu arka plan benzeri bitki dışı negatif örnek üretir
    palette = [(210, 212, 215), (120, 155, 210), (145, 135, 125), (55, 60, 68), (235, 228, 215)]
    base = np.array(palette[int(rng.integers(0, len(palette)))], dtype=np.int16)
    img = np.clip(base + rng.integers(-22, 23, (IMG_SIZE, IMG_SIZE, 3)), 0, 255).astype(np.uint8)
    for _ in range(int(rng.integers(2, 6))):
        c = tuple(int(v) for v in rng.integers(30, 235, 3))
        x1, y1 = int(rng.integers(0, 120)), int(rng.integers(0, 120))
        cv2.rectangle(img, (x1, y1), (x1 + int(rng.integers(20, 60)), y1 + int(rng.integers(20, 60))), c, -1)
    return cv2.GaussianBlur(img, (3, 3), 0)


def build_dataset(root_dir: Path, per_class: int = 120, seed: int = 42) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    samples_dir = root_dir / "data" / "samples"
    healthy_imgs, diseased_imgs = [], []

    for p in sorted(samples_dir.iterdir()):
        if not p.is_file() or p.name.startswith(".") or p.suffix.lower() not in VALID_EXTS:
            continue
        bgr = cv2.imdecode(np.fromfile(str(p), dtype=np.uint8), cv2.IMREAD_COLOR)
        if bgr is None:
            continue
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        (diseased_imgs if "hastalikli" in p.stem.lower() else healthy_imgs).append(rgb)

    if not healthy_imgs or not diseased_imgs:
        raise RuntimeError(f"Eğitim için '{samples_dir}' içinde sağlıklı ve hastalıklı örnekler bulunamadı.")

    xs, ys = [], []
    for idx in range(per_class):
        xs.append(augment_plant_crop(healthy_imgs[idx % len(healthy_imgs)], rng))
        ys.append(0)
        xs.append(augment_plant_crop(diseased_imgs[idx % len(diseased_imgs)], rng))
        ys.append(1)
        xs.append(make_non_plant_sample(rng))
        ys.append(2)
    return np.asarray(xs, dtype=np.float32), np.asarray(ys, dtype=np.int32)


def build_mobilenet_model() -> keras.Model:
    # alpha=0.35 MobileNetV2 omurgası modeli ~2.5 MB altında tutarak hızlı çıkarım ve kolay Git paylaşımı sağlar
    backbone = keras.applications.MobileNetV2(
        input_shape=(IMG_SIZE, IMG_SIZE, 3), include_top=False, alpha=0.35, weights="imagenet"
    )
    backbone.trainable = False

    inputs = keras.Input(shape=(IMG_SIZE, IMG_SIZE, 3))
    x = layers.RandomFlip("horizontal")(inputs)
    x = layers.RandomBrightness(0.12)(x)
    x = layers.RandomContrast(0.12)(x)
    x = layers.Rescaling(1.0 / 127.5, offset=-1.0)(x)
    x = backbone(x, training=False)
    x = layers.GlobalAveragePooling2D()(x)
    x = layers.Dropout(0.25)(x)
    outputs = layers.Dense(len(CLASS_NAMES), activation="softmax")(x)

    model = keras.Model(inputs, outputs, name="sera_mobilenetv2")
    model.compile(optimizer=keras.optimizers.Adam(1.5e-3), loss="sparse_categorical_crossentropy", metrics=["accuracy"])
    return model


def train_and_save(root_dir: Path | None = None, epochs: int = 14) -> dict[str, Any]:
    tf.keras.utils.set_random_seed(42)
    root = root_dir or Path(__file__).resolve().parent.parent
    model_path = root / "models" / "sera_cnn.keras"

    X, y = build_dataset(root, per_class=120, seed=42)
    X_train, X_val, y_train, y_val = train_test_split(X, y, test_size=0.25, stratify=y, random_state=42)

    model = build_mobilenet_model()
    stop = keras.callbacks.EarlyStopping(monitor="val_loss", patience=4, restore_best_weights=True)
    history = model.fit(X_train, y_train, validation_data=(X_val, y_val), epochs=epochs, batch_size=24, callbacks=[stop], verbose=2)

    model_path.parent.mkdir(parents=True, exist_ok=True)
    model.save(model_path)
    y_prob = model.predict(X_val, verbose=0)
    return {
        "model_path": model_path,
        "history": history.history,
        "y_val": y_val,
        "y_pred": np.argmax(y_prob, axis=1),
        "class_names": CLASS_NAMES,
    }


if __name__ == "__main__":
    info = train_and_save()
    size_mb = info["model_path"].stat().st_size / (1024 * 1024)
    acc = float(np.mean(info["y_val"] == info["y_pred"])) * 100.0
    print(f"[OK] Model: {info['model_path']} ({size_mb:.2f} MB) | Doğrulama Accuracy: %{acc:.2f}")
