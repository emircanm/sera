# S.E.R.A. — Segmentasyon ve Erken Risk Analizi (v0.1)

**S.E.R.A.** (*Segmentasyon ve Erken Risk Analizi*), tarımsal yaprak ve meyve yüzeylerindeki hastalık, kloroz, kuru mantar dokusu ve çürük/vuruk alanlarını açıklanabilir OpenCV adımlarıyla milisaniyeler içinde tespit eden açık kaynaklı bir görüntü çözümleme sistemidir.

- **GitHub Deposu:** [https://github.com/emircanm/sera](https://github.com/emircanm/sera)

## Klasör Yapısı (1. Aşama)

```text
01_asama_opencv/
├── backend/
│   └── services/
│       └── image_processor.py            # 5 adımlı açıklanabilir OpenCV motoru (leaf & fruit)
├── data/
│   ├── samples/                          # 8 adet gerçek yaprak ve meyve doğrulama görseli (.jpg)
│   ├── goruntu_ozellikleri.csv           # Notebook tarafından üretilen öznitelik ve hasar tablosu
│   └── README.md                         # Veri toplama stratejisi, sınıflar ve ön işleme notları
├── notebooks/
│   └── 01_veri_analizi_ve_opencv.ipynb   # EDA, histogramlar, 5 aşamalı görsel analiz ve CSV üretimi
├── test_local.py                         # Yerel CLI test ve 5 aşamalı PNG rapor aracı
└── requirements.txt
```

## 5 Adımlı Açıklanabilir OpenCV Hattı

`backend/services/image_processor.py` içindeki `SERAImageProcessor` sınıfı 5 net adımdan oluşur:

1. **`adim_1_on_isleme`:** En-boy oranını koruyarak maks. `800px` ölçekleme + LAB `L` kanalında `CLAHE` + `(5, 5)` GaussianBlur.
2. **`adim_2_nesne_izolasyonu`:** HSV doygunluk filtresiyle nötr arka planı temizleme ve görüntü alanının `%3`'ünden büyük **tüm** ön plan nesnelerini (yan yana 2+ meyve/yaprak dahil) maskeleme.
3. **`adim_3_hasar_maskesi`:**
   - **`leaf` (Yaprak Modu):** LAB + HSV birleşik segmentasyon (kahverengi/siyah nekroz, sararma/kloroz ve kuru grimsi-beyaz mantar dokusu).
   - **`fruit` (Meyve Modu):** Kırmızı/sarı/yeşil sağlam meyve kabuğunu yanlış pozitif saymadan her meyvenin kendi LAB medyan parlaklığına göre koyu çürük, vuruk ve kurt deliklerini tespit etme.
4. **`adim_4_morfoloji`:** Parametrik `3×3`, `5×5` veya `7×7` eliptik çekirdekle önce `MORPH_OPEN`, sonra `MORPH_CLOSE`.
5. **`adim_5_skor_ve_cizim`:** Yarı saydam kızıl ısı/kontur katmanı + yakın lekelerin kümelenmesiyle en büyük 8–10 ana bölgeye temiz numaralı çerçeve çizimi.

## Kurulum, Notebook ve Yerel Test

```bash
git clone https://github.com/emircanm/sera.git
cd sera
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 1. Veri analizi, histogramlar ve OpenCV sunum defteri (data/goruntu_ozellikleri.csv üretir)
jupyter notebook notebooks/01_veri_analizi_ve_opencv.ipynb

# 2. Yerel CLI demo ve tekil görsel testi
python test_local.py --demo
python test_local.py --image data/samples/hastalikli_yaprak_1.jpg --mode leaf --kernel 5
python test_local.py --image data/samples/hastalikli_meyve_1.jpg --mode fruit --kernel 5
```
