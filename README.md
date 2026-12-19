# S.E.R.A. — Segmentasyon ve Erken Risk Analizi (v0.2)

**S.E.R.A.** (*Segmentasyon ve Erken Risk Analizi*), tarımsal yaprak ve meyve yüzeylerindeki hastalık, nekroz ve çürük alanlarını açıklanabilir **OpenCV** adımları ve hafif **MobileNetV2** transfer öğrenme modeliyle tespit eden açık kaynaklı bir görüntü çözümleme sistemidir.

- **GitHub Deposu:** [https://github.com/emircanm/sera](https://github.com/emircanm/sera)

## Klasör Yapısı (2. Aşama)

```text
SERA/
├── backend/
│   └── services/
│       ├── image_processor.py                     # Gölge ve doğal renk korumalı 5 adımlı OpenCV motoru
│       └── hybrid_analyzer.py                     # Çevrimdışı MobileNetV2 ve OpenCV hibrit servisi
├── data/
│   ├── samples/                                   # 8 adet gerçek yaprak ve meyve doğrulama görseli (.jpg)
│   ├── goruntu_ozellikleri.csv                    # Öznitelik ve hasar yüzdesi tablosu
│   └── README.md                                  # Veri toplama stratejisi ve ön işleme notları
├── models/
│   └── sera_cnn.keras                             # Hafif MobileNetV2 (alpha=0.35) transfer öğrenme modeli
├── notebooks/
│   ├── 01_veri_analizi_ve_opencv.ipynb            # EDA, histogramlar, 5 aşamalı görsel analiz ve CSV üretimi
│   └── 02_cnn_egitim_ve_degerlendirme.ipynb       # MobileNetV2 eğitimi, Confusion Matrix, Precision/Recall/F1
├── training/
│   └── train_model.py                             # Renk ve parlaklık çoğaltmalı MobileNetV2 eğitim modülü
├── test_local.py                                  # Hızlı CLI örnek veri doğrulama aracı
└── requirements.txt
```

## Öne Çıkan Özellikler

1. **Merkez Öncelikli Nesne İzolasyonu ve Gölge Elemesi:** Yaprak aralarındaki derin gölge boşlukları, mavi gökyüzü ve kenarlardaki alakasız zemin nesneleri maskeden çıkarılır.
2. **Doğal Renk Geçişi ve Parlama Koruması:** Sağlıklı meyve ve yapraklardaki yüksek doygunluklu canlı renk geçişleri ile su/güneş yansımaları hasar dışı bırakılır; düşük doygunluklu nekroz ve çürük anomalilerine odaklanılır.
3. **Çevrimdışı Hafif MobileNetV2 Hibrit Kontrolü:** Yerel `models/sera_cnn.keras` modeli internet bağlantısı gerektirmeden yüklenir; bitki dışı görsellerde veya düşük güven skorunda rastgele hasar yüzdesi yerine açık uyarı döndürülür.

## Kurulum ve Çalıştırma

```bash
git clone https://github.com/emircanm/sera.git
cd sera
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 1. Tüm örnek görselleri tek satırda test et
python test_local.py

# 2. MobileNetV2 modelini eğit
python training/train_model.py

# 3. Jupyter defterlerini incele
jupyter notebook notebooks/01_veri_analizi_ve_opencv.ipynb
jupyter notebook notebooks/02_cnn_egitim_ve_degerlendirme.ipynb
```
