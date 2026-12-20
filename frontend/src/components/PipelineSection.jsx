const STEPS = [
  {
    num: "01",
    title: "LAB CLAHE Işık Dengeleme",
    desc: "Görüntü LAB renk uzayına alınır; yalnızca parlaklık (L) kanalına CLAHE uygulanarak gölge ve sert güneş farkları renk tonlarını bozmadan dengelenir.",
    svg: (
      <svg viewBox="0 0 120 48" className="h-11 w-full" aria-hidden="true">
        <rect x="4" y="8" width="32" height="32" rx="6" fill="#E5E7EB" />
        <rect x="44" y="8" width="32" height="32" rx="6" fill="#155E3D" fillOpacity="0.22" />
        <rect x="84" y="8" width="32" height="32" rx="6" fill="#155E3D" />
        <path d="M12 32 L28 16 M52 32 L68 16 M92 32 L108 16" stroke="#111815" strokeOpacity="0.3" strokeWidth="2" />
      </svg>
    ),
  },
  {
    num: "02",
    title: "HSV ve LAB Doku Segmentasyonu",
    desc: "Arka plandan ayrılan her nesne içinde yaprak modunda nekroz, kloroz ve kuru mantar; meyve modunda ise medyan parlaklık anomalileri ayrıştırılır.",
    svg: (
      <svg viewBox="0 0 120 48" className="h-11 w-full" aria-hidden="true">
        <circle cx="32" cy="24" r="15" fill="#155E3D" fillOpacity="0.2" stroke="#155E3D" strokeWidth="2" />
        <circle cx="62" cy="24" r="15" fill="#B45309" fillOpacity="0.2" stroke="#B45309" strokeWidth="2" />
        <circle cx="92" cy="24" r="15" fill="#B91C1C" fillOpacity="0.2" stroke="#B91C1C" strokeWidth="2" />
      </svg>
    ),
  },
  {
    num: "03",
    title: "Morfolojik Opening ve Closing",
    desc: "Seçilen 3×3, 5×5 veya 7×7 eliptik çekirdekle önce Opening sensör parazitlerini siler, ardından Closing leke içi kopuklukları birleştirir.",
    svg: (
      <svg viewBox="0 0 120 48" className="h-11 w-full" aria-hidden="true">
        <rect x="10" y="10" width="28" height="28" rx="6" fill="#F6F7F4" stroke="#525B56" strokeDasharray="3 2" />
        <circle cx="18" cy="18" r="2" fill="#B91C1C" />
        <circle cx="28" cy="28" r="5" fill="#B91C1C" />
        <path d="M46 24 H68" stroke="#155E3D" strokeWidth="2" strokeLinecap="round" />
        <path d="M64 19 L70 24 L64 29" fill="none" stroke="#155E3D" strokeWidth="2" strokeLinecap="round" />
        <rect x="78" y="10" width="28" height="28" rx="6" fill="#F6F7F4" stroke="#155E3D" />
        <circle cx="92" cy="24" r="7" fill="#B91C1C" />
      </svg>
    ),
  },
  {
    num: "04",
    title: "Kontur Kümeleme ve Hibrit CNN",
    desc: "Yakın lekeler ana odaklara kümelenip ısı/kontur katmanıyla çizilir; hafif Keras CNN modeli (<5 MB) ikincil derin öğrenme referans skoru üretir.",
    svg: (
      <svg viewBox="0 0 120 48" className="h-11 w-full" aria-hidden="true">
        <rect x="14" y="10" width="38" height="28" rx="4" fill="#B91C1C" fillOpacity="0.14" stroke="#B91C1C" strokeWidth="1.5" />
        <rect x="14" y="6" width="14" height="10" rx="2" fill="#B91C1C" />
        <rect x="64" y="14" width="42" height="20" rx="10" fill="#155E3D" fillOpacity="0.14" stroke="#155E3D" strokeWidth="1.5" />
        <circle cx="76" cy="24" r="3" fill="#155E3D" />
        <circle cx="88" cy="24" r="3" fill="#0F766E" />
        <circle cx="99" cy="24" r="3" fill="#155E3D" />
      </svg>
    ),
  },
];

export default function PipelineSection() {
  return (
    <section id="nasil-calisir" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="mb-8 max-w-2xl">
        <p className="text-xs font-bold uppercase tracking-widest text-[#155E3D]">
          Dijital Görüntü Çözümleme Mimarisi
        </p>
        <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#111815] sm:text-3xl">
          Kara kutu değil, her adımı izlenebilir 4 temel görüntü işleme katmanı
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#525B56]">
          S.E.R.A. her analizde yalnızca bir risk etiketi vermez; ham pikselden nihai kontur kümesine kadar her ara dönüşümü kanıt olarak sunar.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((step) => (
          <article
            key={step.num}
            className="flex flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-white p-5 shadow-xs"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="rounded-lg bg-[#F6F7F4] px-2.5 py-1 text-xs font-bold text-[#155E3D]">
                  ADIM {step.num}
                </span>
              </div>
              <div className="my-4 rounded-xl border border-[#E5E7EB]/80 bg-[#F6F7F4]/70 p-2.5">
                {step.svg}
              </div>
              <h3 className="text-sm font-bold text-[#111815]">{step.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-[#525B56]">{step.desc}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
