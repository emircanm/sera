# S.E.R.A. Veri Klasörü (`data/`)

Bu klasör, **S.E.R.A. (Segmentasyon ve Erken Risk Analizi)** projesinin 1. aşamasındaki keşifsel veri analizi (EDA) ve OpenCV segmentasyon doğrulaması için kullanılan örnek tarımsal görüntüleri ve çıkarılan öznitelik tablosunu barındırır.

## Veri Toplama Stratejisi
- **Açık Kaynak Referans (PlantVillage):** Yaprak hastalıkları için literatürde standart kabul edilen PlantVillage veri setinden referans alınan sağlıklı ve hastalıklı (nekroz, kloroz, mantar lekeli) yaprak örnekleri temel alınmıştır.
- **Yerel ve Gerçek Dünya Örnekleri (`data/samples/`):** Sistemin yalnızca tek tip stüdyo görüntülerinde değil, farklı ışık, arka plan ve yüzey dokularında da sınanması için 4 yaprak ve 4 meyve olmak üzere toplam **8 gerçek `.jpg` örnek görsel** derlenmiştir.
- **Ham Veri Yönetimi:** Büyük boyutlu eğitim veri setleri (`.gitignore` içinde tanımlı `data/raw/`) depoya eklenmez; repoda yalnızca hafif ve tekrarlanabilir doğrulama örnekleri (`data/samples/`) ve öznitelik çıktısı (`data/goruntu_ozellikleri.csv`) tutulur.

## Hedef Sınıflar ve Analiz Modları
| Dosya Adı Deseni | Analiz Modu | Sınıf Etiketi | Amaç |
| :--- | :--- | :--- | :--- |
| `saglikli_yaprak_*.jpg` | `leaf` | `Sağlıklı` | Yeşil klorofil dokusunun yanlış pozitif üretmediğini doğrulama |
| `hastalikli_yaprak_*.jpg` | `leaf` | `Hastalıklı` | Kloroz, kahverengi nekroz ve kuru mantar lekelerinin tespiti |
| `saglikli_meyve_*.jpg` | `fruit` | `Sağlıklı` | Kırmızı/sarı sağlam meyve kabuğunun hasar sayılmadığını doğrulama |
| `hastalikli_meyve_*.jpg` | `fruit` | `Hastalıklı` | Çürük, vuruk ve koyu yüzey anomalilerinin medyan parlaklık analiziyle tespiti |

## Ön İşleme İhtiyacı
- **Çözünürlük Standardizasyonu:** Farklı kamera ve kaynaklardan gelen görüntüler farklı boyut ve en-boy oranlarına sahiptir; maksimum kenar `800px` olacak şekilde oranlı küçültme (`INTER_AREA`), morfolojik çekirdek boyutlarının (`3×3`, `5×5`, `7×7`) her görüntüde tutarlı çalışmasını sağlar.
- **Işık ve Kontrast Dengeleme (LAB CLAHE):** Dış ortam çekimlerinde gölge veya parlama nedeniyle RGB değerleri kayar. Yalnızca LAB uzayının `L` (parlaklık) kanalına `CLAHE` uygulanması renk tonlarını bozmadan kontrastı standartlaştırır.
- **Gürültü Bastırma (GaussianBlur):** `(5, 5)` Gaussian bulanıklaştırma, eşikleme öncesinde kamera sensör gürültüsünü ve tekil yansıma parazitlerini azaltır.

## Üretilen Çıktı
- **`data/goruntu_ozellikleri.csv`:** `notebooks/01_veri_analizi_ve_opencv.ipynb` çalıştırıldığında 8 örnek görselin çözünürlük, ortalama LAB parlaklığı, hasar yüzdesi, temiz alan oranı ve leke kümesi sayısı otomatik olarak dışa aktarılır.
