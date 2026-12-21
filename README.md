# S.E.R.A. — Segmentasyon ve Erken Risk Analizi

![Python](https://img.shields.io/badge/Python-3.12-155E3D?style=flat-square)
![OpenCV](https://img.shields.io/badge/OpenCV-Açıklanabilir_Görüntü_İşleme-0F766E?style=flat-square)
![TensorFlow](https://img.shields.io/badge/TensorFlow%2FKeras-MobileNetV2-B45309?style=flat-square)
![FastAPI](https://img.shields.io/badge/FastAPI-REST_API-111815?style=flat-square)
![React](https://img.shields.io/badge/React_%2B_Vite-Tailwind_CSS-155E3D?style=flat-square)

**S.E.R.A.**, tarımsal yaprak ve meyve görüntülerinde hastalık, kloroz, nekroz ve yüzey çürüklerini milisaniyeler içinde tespit eden açıklanabilir bir bilgisayarlı görü sistemidir. Dış ücretli bulut servislerine bağımlı kalmadan tamamen yerel ortamda çalışır ve her tespiti 5 aşamalı görsel kanıtla sunar.

- **Canlı Web Arayüzü:** [https://sera.emirchan.com](https://sera.emirchan.com)

---

## Projenin Amacı ve Hibrit Mimari

Tarımsal üretimde yaprak ve meyve hastalıklarının erken evrede fark edilmesi verim kaybını doğrudan azaltır. Salt derin öğrenmeye dayalı kara kutu modeller yalnızca bir sınıf etiketi ürettiği için hasarın meyve veya yaprak yüzeyinin yüzde kaçına yayıldığını açıklamaz. **S.E.R.A.**, bu eksikliği gidermek için iki katmanlı bir hibrit mimari kullanır:

1. **Açıklanabilir OpenCV Segmentasyon Hattı:** Görüntüyü oranlı ölçekler, LAB parlaklık kanalında CLAHE ile ışık dengeler, yaprak ve meyve modlarına özel nesne izolasyonu uygular, renk ve kromatik sapma analizleriyle hasar maskesini çıkarır ve morfolojik filtreleme sonrası kümelenmiş leke bölgelerini hesaplar.
2. **Hafif MobileNetV2 Sınıflandırıcı:** Transfer öğrenme ile eğitilmiş 2.18 MB boyutundaki yerel `models/sera_cnn.keras` modeli, görüntünün sağlıklı bitki, hastalıklı bitki veya bitki dışı bir kare olduğunu çevrimdışı doğrular.
3. **Akıllı Tür ve Mod Koruması:** Nesne maskesi içindeki baskın HSV renk dağılımı incelenerek görselin yaprak mı yoksa meyve yüzeyi mi olduğu otomatik saptanır. Seçili analiz modu nesne türüyle uyuşmadığında rapor panelinde tek tıkla geçiş uyarısı verilir; canlı kamera akışında algılanan tür rozet olarak gösterilir.

### Neden SVM veya Klasik Regresyon Yerine Bu Mimari Seçildi?

Destek Vektör Makineleri ve klasik regresyon modelleri ham piksel matrisleri yerine önceden elle çıkarılmış sabit öznitelik vektörlerine ihtiyaç duyar ve yaprak damarı, ışık yansıması veya düzensiz çürük dokusu gibi uzamsal örüntülerde genelleme gücü sınırlı kalır. MobileNetV2 omurgası, ImageNet ağırlıklarıyla gelen zengin uzamsal doku filtrelerini düşük parametre maliyetiyle taşır; OpenCV segmentasyon katmanı ise piksel bazlı kesin hasar yüzdesi ve görsel kanıt sağlayarak bu iki yaklaşımın güçlü yönlerini birleştirir.

---

## Web Arayüzü ve 5 Aşamalı Analiz Çıktıları

### 5 Aşamalı Yaprak Analizi

![Yaprak 5 Aşamalı Analiz](docs/images/yaprak_5_asama.png)

### 5 Aşamalı Meyve Analizi

![Meyve 5 Aşamalı Analiz](docs/images/meyve_5_asama.png)

### Web Arayüzü Ekranları

Aşağıdaki görseller botanik giriş ekranını, etkileşimli alan seçimini ve canlı kamera tarama görünümünü özetler. Canlı Kamera HUD modunda varsayılan olarak açık gelen merkezi **Odak Kutusu (ROI)**, yalnızca hedef nesne alanını kırpıp işleyerek arka plan gürültüsünü dışlar:

| Giriş Ekranı | Alan Seçimi ve Analiz Stüdyosu | Canlı Kamera HUD |
| :---: | :---: | :---: |
| ![Giriş Ekranı](docs/images/ui_landing.jpg) | ![Alan Seçimi](docs/images/ui_roi.jpg) | ![Canlı HUD](docs/images/ui_hud.jpg) |

---

## Hata Analizi ve Kalibrasyon İyileştirmeleri

Gerçek saha ve iç mekân fotoğrafları üzerinde yapılan deneylerde karşılaşılan yanlış pozitif ve yanlış negatif hatalar aşamalı kalibrasyonla giderilmiştir:

| Hata Türü | Gözlenen Sorun | Uygulanan Mühendislik Çözümü |
| :--- | :--- | :--- |
| **Yanlış Pozitif (FP)** | Beyaz ve açık renkli masaya düşen nötr gri meyve gölgesinin nesne maskesine ve hasar hesabına girmesi | LAB kroma değeri hesaplanarak düşük doygunluklu akromatik gri masa gölgeleri nesne ve hasar maskesinden çıkarıldı |
| **Yanlış Pozitif (FP)** | Küresel meyvelerin alt kenar gölgesi ve ince sap sınırının çürük olarak işaretlenmesi | Meyve dış konturu doldurulduktan sonra nesne boyutuna orantılı iç erozyon uygulanarak kenar gölgesi dışlandı |
| **Yanlış Pozitif (FP)** | Sağlıklı koyu kırmızı elma kabuğunun kahverengi çürükle karıştırılması | Saf kırmızı ton ve yüksek doygunluk taşıyan canlı kabuk dokusu özel koruma filtresiyle hasar dışı bırakıldı |
| **Yanlış Negatif (FN)** | Yapraktaki açık kahverengi kuru dokuların ve belirgin sarı kloroz alanlarının eksik sayılması | Yaprak segmentasyonuna açık kahve, bej-saman kuru doku ve sarı kloroz eşikleri sağlıklı yeşil doku korunarak eklendi |
| **Yanlış Negatif (FN)** | Büyük morfolojik çekirdek seçimlerinde küçük mantar beneklerinin aşınarak kaybolması | Gürültü temizliği ince 3x3 opening ile sınırlandırıldı, ardından genişletilmiş closing ile leke içi boşluklar dolduruldu |
| **Yanlış Negatif (FN)** | Meyve üzerindeki mat yüzey çiziklerinin yalnızca parlaklık eşiğinde gözden kaçması | Gölgeye bağışık adaptif LAB kromatik sapma ve doygunluk düşüşü hesabı devreye alındı |
| **Yanlış Negatif (FN)** | Farklı bitki türlerinde veya açılarda CNN güveni düştüğünde geçerli yaprağın belirsiz olarak reddedilmesi | OpenCV geçerli bitki maskesi ve renk profili doğruladığında ölçüm korunup bilgi notuyla akıllı hibrit sonuç döndürüldü |

---

## 8 Gerçek Örnek Doğrulama Tablosu

`data/samples/` klasöründeki 8 gerçek yaprak ve meyve fotoğrafının varsayılan 5x5 çekirdek ile elde edilen doğrulama sonuçları:

| Örnek Görsel | Analiz Modu | Hasar Oranı | Risk Sınıfı |
| :--- | :---: | ---: | :--- |
| `saglikli_yaprak_1.jpg` | `leaf` | `%1.26` | Sağlıklı |
| `saglikli_yaprak_2.jpg` | `leaf` | `%1.22` | Sağlıklı |
| `hastalikli_yaprak_1.jpg` | `leaf` | `%5.48` | Hafif Risk |
| `hastalikli_yaprak_2.jpg` | `leaf` | `%10.16` | Orta Risk |
| `saglikli_meyve_1.jpg` | `fruit` | `%1.22` | Sağlıklı |
| `saglikli_meyve_2.jpg` | `fruit` | `%0.78` | Sağlıklı |
| `hastalikli_meyve_1.jpg` | `fruit` | `%5.42` | Hafif Risk |
| `hastalikli_meyve_2.jpg` | `fruit` | `%5.88` | Hafif Risk |

---

## Proje Dizin Yapısı

| Yol | Görev ve İçerik |
| :--- | :--- |
| `backend/services/image_processor.py` | 5 adımlı açıklanabilir OpenCV segmentasyon motoru |
| `backend/services/hybrid_analyzer.py` | Çevrimdışı MobileNetV2 ve OpenCV hibrit karar servisi |
| `backend/main.py` | FastAPI REST sunucusu ve akıllı hibrit doğrulama uç noktaları |
| `training/train_model.py` | Renk ve parlaklık çoğaltmalı hafif MobileNetV2 eğitim betiği |
| `models/sera_cnn.keras` | Yerel çevrimdışı çalışan eğitilmiş MobileNetV2 ağırlık dosyası |
| `data/samples/` | 8 adet gerçek yaprak ve meyve doğrulama fotoğrafı |
| `data/goruntu_ozellikleri.csv` | Keşifsel veri analiziyle çıkarılan görüntü öznitelik tablosu |
| `notebooks/01_veri_analizi_ve_opencv.ipynb` | EDA, HSV ve LAB histogramları ile 5 aşamalı görsel analiz defteri |
| `notebooks/02_cnn_egitim_ve_degerlendirme.ipynb` | MobileNetV2 eğitimi, karışıklık matrisi, Precision, Recall ve F1 metrikleri |
| `notebooks/03_canli_test_arayuzu.ipynb` | `ipywidgets` tabanlı etkileşimli canlı test defteri |
| `frontend/` | React, Vite ve Tailwind CSS ile geliştirilen modern web arayüzü ve derlenmiş statik çıktısı |
| `baslat_windows.bat` | Windows üzerinde Node.js gerektirmeden 3 modlu (Yerel, Yerel Ağ ve Cloudflare HTTPS Tünel) başlatıcı |
| `docs/images/` | 5 aşamalı analiz çıktıları ve web arayüzü görselleri |
| `Dockerfile` | Hugging Face Spaces ve konteyner dağıtımı için Python 3.12 imajı |

---

## Kurulum Rehberi

### Gereksinimler

- **Python 3.12** zorunludur.
- **Node.js 18+** yalnızca web arayüzünü yerel ortamda derlemek veya geliştirmek için opsiyonel olarak gereklidir.

### macOS ve Linux

```bash
git clone https://github.com/emircanm/sera.git
cd sera
python3.12 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
```

### Windows PowerShell

```powershell
git clone https://github.com/emircanm/sera.git
cd sera
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
pip install --upgrade pip
pip install -r requirements.txt
```

---

## Çalıştırma Modları

### 1. Komut Satırı Doğrulama Testi

Tüm örnek görselleri tek komutla tarayarak mod, hasar yüzdesi ve risk sınıfını listeler:

```bash
python test_local.py
```

### 2. Jupyter Notebook İnceleme ve Canlı Test

```bash
jupyter notebook notebooks/01_veri_analizi_ve_opencv.ipynb
jupyter notebook notebooks/02_cnn_egitim_ve_degerlendirme.ipynb
jupyter notebook notebooks/03_canli_test_arayuzu.ipynb
```

### 3. FastAPI Sunucusu ve Web Arayüzü (Node.js Gerektirmeden Tek Port)

Derlenmiş web arayüzü `frontend/dist` altında repoda hazır bulunduğu için Node.js kurmadan tek komutla hem API hem tam React arayüzünü `http://127.0.0.1:8000` adresinden başlatabilirsiniz:

- **Windows 3 Modlu Başlatıcı (`baslat_windows.bat`):** Proje klasöründeki **`baslat_windows.bat`** dosyasına çift tıklayın. `.venv` ortamı yoksa otomatik kurar, varsa kurulumu atlayarak doğrudan 3 seçenekli menüyü açar: **1) Yerel Mod** (`http://127.0.0.1:8000`), **2) Yerel Ağ Modu** (`0.0.0.0:8000` ve IPv4 adres listesi) ve **3) Canlı Mobil Kamera Modu** (Cloudflare HTTPS tüneli). Yerel ağ IP adresleri ve `*.trycloudflare.com` gibi tünel alan adlarında arayüz `?api=` parametresine gerek kalmadan doğrudan mevcut sunucu adresine otomatik bağlanır.
- **macOS ve Linux Tek Komut:**

```bash
uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Frontend kodunu geliştirmek isteyenler için opsiyonel Vite geliştirme sunucusu:

```bash
cd frontend
npm install
npm run dev
```

Yerel ağdaki mobil cihazlardan test etmek için backend sunucusunu `--host 0.0.0.0` ve frontend sunucusunu `npm run dev -- --host` parametreleriyle başlatabilirsiniz. Farklı bir sunucu adresi bağlamak için tarayıcı adres çubuğuna `?api=https://sunucu-adresiniz` eklemeniz yeterlidir; sıfırlamak için `?api=reset` kullanılır.

---

## Akademik Sınırlılıklar

- **Tek Yönlü İç Mekân Işığı:** Tek bir güçlü pencere veya masa lambası altında çekilen küresel meyvelerde karşı kenarda hafif kalıntı gölge oluşabilir; homojen dağınık ışık en yüksek doğruluğu verir.
- **Renk Değişimi Olmayan Fiziksel Buruşukluk:** Kabuk rengini değiştirmeyen saf mekanik çökme veya hafif su kaybı buruşuklukları 2 boyutlu renk tabanlı segmentasyonda sınırlı görünür.
- **Elde Tutulan Meyvelerde Ten Rengi Çakışması:** El veya parmakların kadraja girdiği yakın çekimlerde sıcak ten tonları meyve dokusuyla çakışabilir. Bu durumlarda fotoğraf yüklemede etkileşimli **Alan Seçimi (ROI)** aracının, canlı kamera akışında ise varsayılan açık **Odak Kutusu (ROI)** çerçevesinin kullanılması önerilir.

---

## Geliştirici

**Emircan Ucay**  
Burdur Mehmet Akif Ersoy Üniversitesi — Bilişim Sistemleri ve Teknolojileri
