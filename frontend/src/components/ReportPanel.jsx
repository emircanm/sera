import { useState } from "react";
import { AlertTriangle, BrainCircuit, CheckCircle2, Clock, Download, Info, Layers, RefreshCw, ShieldCheck } from "lucide-react";

const STAGES = [
  {
    key: "original",
    title: "1. Orijinal",
    note: "Görüntü en-boy oranı korunarak en fazla 800px kenar uzunluğuna ölçeklenir; böylece morfolojik filtreler tüm çözünürlüklerde tutarlı çalışır.",
  },
  {
    key: "clahe",
    title: "2. LAB CLAHE",
    note: "LAB renk uzayında yalnızca parlaklık (L) kanalına CLAHE ve 5×5 GaussianBlur uygulanarak renk tonları bozulmadan ortam ışığı dengelenir.",
  },
  {
    key: "object_mask",
    title: "3. Nesne Maskesi",
    note: "HSV doygunluk filtresiyle düz arka plan elenir ve görüntü alanının %3'ünden büyük tüm yaprak/meyve konturları ön plan olarak maskelenir.",
  },
  {
    key: "damage_mask",
    title: "4. Hasar Maskesi",
    note: "Seçilen moda göre (Yaprak: LAB+HSV nekroz/kloroz/kuru mantar; Meyve: medyan parlaklık anomalisi) hasarlı pikseller morfolojik Opening+Closing ile temizlenir.",
  },
  {
    key: "annotated",
    title: "5. İşaretli Isı/Kontur Sonucu",
    note: "Hasarlı doku yarı saydam kızıl katmanla vurgulanır ve yakın lekeler kümelenerek en büyük ana odaklara okunaklı numaralı çerçeveler çizilir.",
  },
];

function severityBadge(severity) {
  switch (severity) {
    case "Yüksek Risk":
      return {
        pill: "border-red-200 bg-red-50 text-[#B91C1C]",
        bar: "bg-[#B91C1C]",
      };
    case "Orta Risk":
      return {
        pill: "border-amber-200 bg-amber-50 text-[#B45309]",
        bar: "bg-[#B45309]",
      };
    case "Hafif Risk":
      return {
        pill: "border-amber-200 bg-amber-50/70 text-[#92400E]",
        bar: "bg-amber-500",
      };
    default:
      return {
        pill: "border-emerald-200 bg-emerald-50 text-[#155E3D]",
        bar: "bg-[#155E3D]",
      };
  }
}

export default function ReportPanel({ report, onSwitchModeAndRetry, isRetrying = false }) {
  const [selectedStage, setSelectedStage] = useState("annotated");
  const [activeSide, setActiveSide] = useState("front");

  if (!report) {
    return (
      <div className="rounded-2xl border border-dashed border-[#D6DCD8] bg-[#F6F7F4]/60 p-8 text-center">
        <p className="text-sm font-semibold text-[#111815]">Analiz Sonucu Bekleniyor</p>
        <p className="mx-auto mt-1 max-w-md text-xs text-[#525B56]">
          Fotoğraf yükleyin, mobil kamera ile çekin veya yukarıdaki hızlı demo butonlarından biriyle 5 aşamalı görsel raporu anında inceleyin.
        </p>
      </div>
    );
  }

  const badge = severityBadge(report.severity_class);
  const hasDualViews = Boolean(
    report.multi_view && report.views?.front?.images && report.views?.back?.images
  );
  const currentSide = hasDualViews ? activeSide : "front";
  const stages = hasDualViews
    ? report.views[currentSide]?.images || report.images || {}
    : report.images || {};
  const activeMeta = STAGES.find((s) => s.key === selectedStage) || STAGES[4];
  const activeImg = stages[activeMeta.key] || stages.annotated || stages.original || "";

  const handleDownloadJson = () => {
    const { images: _img, views, ...summary } = report;
    const cleanPayload = views
      ? {
          ...summary,
          views: {
            front: { ...views.front, images: undefined },
            back: { ...views.back, images: undefined },
          },
        }
      : summary;
    const blob = new Blob([JSON.stringify(cleanPayload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sera-rapor-${report.mode || "leaf"}-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 border-t border-[#E5E7EB] pt-6">
      {/* Statik Demo Bilgi Bandı */}
      {report.static_demo && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-2xl border border-[#155E3D]/25 bg-[#155E3D]/8 px-4 py-3 text-xs font-medium text-[#155E3D]"
        >
          <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Statik demo modundasınız. Kendi fotoğrafınızı analiz etmek için yerel Python motorunu başlatın.
          </p>
        </div>
      )}

      {/* Ana Karar Özeti ve Zirai Yorum */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#E5E7EB] bg-[#F6F7F4] p-4 sm:flex-row sm:items-center">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${badge.pill}`}>
              {report.severity_class === "Sağlıklı" ? (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {report.severity_class}
            </span>
            <span className="rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#525B56]">
              Mod: {report.mode === "fruit" ? "Meyve Yüzeyi" : "Yaprak"}
            </span>
            {report.multi_view && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-[#B45309]">
                <Layers className="h-3 w-3" aria-hidden="true" />
                Çift Yüz Birleşik
              </span>
            )}
          </div>
          <p className="text-sm font-medium text-[#111815]">{report.advisory_note}</p>
        </div>

        <button
          type="button"
          onClick={handleDownloadJson}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-[#D6DCD8] bg-white px-3.5 py-2 text-xs font-semibold text-[#111815] transition hover:border-[#155E3D] hover:text-[#155E3D]"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          JSON Rapor İndir
        </button>
      </div>

      {/* Mod Uyumsuzluğu Uyarı Bandı (Risk kartının hemen altında) */}
      {report.mode_warning && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-2.5 text-xs font-medium text-[#92400E]"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" aria-hidden="true" />
            <span>{report.mode_warning}</span>
          </div>
          {onSwitchModeAndRetry && (report.suggested_mode || report.detected_type) && (
            <button
              type="button"
              disabled={isRetrying}
              onClick={() => onSwitchModeAndRetry(report.suggested_mode || report.detected_type)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#B45309] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#92400E] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isRetrying ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              {isRetrying
                ? "Yeniden Taranıyor..."
                : (report.suggested_mode || report.detected_type) === "fruit"
                  ? "Meyve Yüzey Moduna Geç"
                  : "Yaprak Hastalık Moduna Geç"}
            </button>
          )}
        </div>
      )}

      {/* Ana Metrik Kartları (OpenCV Piksel Kanıtı) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#525B56]">Hasarlı Yüzey Oranı</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-[#B91C1C]">
            {report.damage_percentage !== null && report.damage_percentage !== undefined
              ? `%${report.damage_percentage}`
              : "Belirsiz"}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
            <div
              className={`h-full rounded-full ${badge.bar}`}
              style={{
                width: `${Math.min(100, Math.max(0, Number(report.damage_percentage) || 0))}%`,
              }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#525B56]">Temiz Alan Oranı</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-[#155E3D]">
            {report.damage_percentage !== null && report.damage_percentage !== undefined
              ? `%${report.clean_percentage ?? Math.max(0, 100 - report.damage_percentage).toFixed(2)}`
              : "-"}
          </p>
          <p className="mt-1.5 text-[11px] text-[#525B56]">
            {report.object_count ?? 0} nesne izole edildi
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
          <p className="text-[11px] font-medium text-[#525B56]">Ana Leke Kümesi</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-[#111815]">
            {report.lesion_count}
          </p>
          <p className="mt-1.5 text-[11px] text-[#525B56]">
            En büyük: %{report.largest_lesion_ratio}
          </p>
        </div>

        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-3.5">
          <div className="flex items-center gap-1 text-[11px] font-medium text-[#525B56]">
            <Clock className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
            İşlem Süresi
          </div>
          <p className="mt-1 text-2xl font-bold tracking-tight text-[#0F766E]">
            {report.processing_time_ms} <span className="text-sm font-semibold">ms</span>
          </p>
          <p className="mt-1.5 text-[11px] text-[#525B56]">
            Çekirdek: {report.kernel_size}×{report.kernel_size}
          </p>
        </div>

        {/* Şeffaf CNN Referans Skoru */}
        <div className="col-span-2 rounded-2xl border border-[#E5E7EB] bg-[#F6F7F4]/70 p-3.5 sm:col-span-1">
          <div className="flex items-center gap-1 text-[11px] font-medium text-[#525B56]">
            <BrainCircuit className="h-3.5 w-3.5 text-[#155E3D]" aria-hidden="true" />
            CNN Referans Skoru
          </div>
          <p className="mt-1 text-xl font-bold tracking-tight text-[#111815]">
            {report.cnn_disease_probability !== null && report.cnn_disease_probability !== undefined
              ? `%${report.cnn_disease_probability}`
              : "Salt OpenCV"}
          </p>
          {report.cnn_available ? (
            <span
              className={`mt-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                report.cnn_training_source === "real"
                  ? "bg-emerald-100 text-[#155E3D]"
                  : "bg-amber-100 text-[#92400E]"
              }`}
            >
              {report.cnn_training_source === "real" ? (
                <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
              ) : (
                <Info className="h-3 w-3 shrink-0" aria-hidden="true" />
              )}
              {report.cnn_training_source === "real"
                ? "Gerçek Veri Ağırlığı"
                : "Demo/Sentetik Ağırlık — Gerçek Veri ile Güncellenebilir"}
            </span>
          ) : (
            <p className="mt-1 text-[10px] text-[#525B56]">Ana karar OpenCV ile üretildi</p>
          )}
        </div>
      </div>

      {/* 5 Aşamalı İnteraktif Görsel İnceleme */}
      {Object.keys(stages).length > 0 && (
        <div className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h3 className="text-sm font-bold text-[#111815]">
                5 Aşamalı İnteraktif Görüntü İşleme İncelemesi
              </h3>
              {hasDualViews && (
                <div
                  role="group"
                  aria-label="Yüz seçimi"
                  className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#F6F7F4] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={currentSide === "front"}
                    onClick={() => setActiveSide("front")}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      currentSide === "front"
                        ? "bg-white text-[#155E3D] shadow-xs"
                        : "text-[#525B56] hover:text-[#111815]"
                    }`}
                  >
                    Ön Yüz
                  </button>
                  <button
                    type="button"
                    aria-pressed={currentSide === "back"}
                    onClick={() => setActiveSide("back")}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      currentSide === "back"
                        ? "bg-white text-[#155E3D] shadow-xs"
                        : "text-[#525B56] hover:text-[#111815]"
                    }`}
                  >
                    Arka Yüz
                  </button>
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Görüntü işleme aşamaları">
              {STAGES.map((st) => {
                const active = activeMeta.key === st.key;
                return (
                  <button
                    key={st.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedStage(st.key)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-[#155E3D] text-white"
                        : "bg-[#F6F7F4] text-[#525B56] hover:text-[#111815]"
                    }`}
                  >
                    {st.title}
                  </button>
                );
              })}
            </div>
          </div>

          {activeImg && (
            <div className="space-y-2.5">
              <div className="aspect-video w-full overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#111815]">
                <img
                  src={activeImg}
                  alt={activeMeta.title}
                  width={800}
                  height={450}
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="flex items-start gap-2 rounded-xl border border-[#155E3D]/15 bg-[#F6F7F4] px-3.5 py-2.5 text-xs text-[#111815]">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#155E3D]" aria-hidden="true" />
                <p>
                  <strong className="font-semibold text-[#155E3D]">{activeMeta.title}:</strong>{" "}
                  {activeMeta.note}
                </p>
              </div>
            </div>
          )}

          {/* Küçük 5 Aşama Şeridi */}
          <div className="grid grid-cols-2 gap-2.5 pt-1 sm:grid-cols-5">
            {STAGES.map((st) => {
              const src = stages[st.key];
              if (!src) return null;
              const isSelected = activeMeta.key === st.key;
              return (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setSelectedStage(st.key)}
                  className={`overflow-hidden rounded-xl border p-1.5 text-left transition ${
                    isSelected
                      ? "border-[#155E3D] bg-[#155E3D]/5 ring-1 ring-[#155E3D]"
                      : "border-[#E5E7EB] bg-[#F6F7F4]/50 hover:border-[#155E3D]/40"
                  }`}
                >
                  <div className="aspect-[4/3] w-full overflow-hidden rounded-lg bg-[#111815]">
                    <img
                      src={src}
                      alt={st.title}
                      width={240}
                      height={180}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <span className="mt-1.5 block truncate text-[11px] font-semibold text-[#111815]">
                    {st.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
