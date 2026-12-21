import { useEffect, useId, useRef, useState } from "react";
import { Apple, Crop, ImagePlus, Layers, Leaf, Play, Smartphone, Sparkles, Trash2, UploadCloud, X } from "lucide-react";
import { ALLOW_STATIC_DEMO_FALLBACK, API_BASE_URL } from "../config";

const DEMO_SAMPLES = {
  healthyLeaf: { url: "./demos/saglikli_yaprak_1.jpg", fileName: "saglikli_yaprak_1.jpg", mode: "leaf" },
  diseasedLeaf: { url: "./demos/hastalikli_yaprak_1.jpg", fileName: "hastalikli_yaprak_1.jpg", mode: "leaf" },
  healthyFruit: { url: "./demos/saglikli_meyve_1.jpg", fileName: "saglikli_meyve_1.jpg", mode: "fruit" },
  diseasedFruit: { url: "./demos/hastalikli_meyve_1.jpg", fileName: "hastalikli_meyve_1.jpg", mode: "fruit" },
};

function isMobileDevice() {
  if (typeof window === "undefined") return false;
  return (
    Boolean(window.matchMedia?.("(pointer: coarse)")?.matches) ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "")
  );
}

export default function ImageUploader({
  mode,
  kernelSize,
  externalFile,
  onClearExternalFile,
  onModeChange,
  onOpenLiveCamera,
  onAnalysisComplete,
  onError,
}) {
  const isMobile = isMobileDevice();
  const frontInputId = useId();
  const mobileCameraId = useId();
  const backInputId = useId();
  const previewImgRef = useRef(null);
  const roiStartRef = useRef(null);

  const [frontFile, setFrontFile] = useState(null);
  const [frontPreview, setFrontPreview] = useState("");
  const [roi, setRoi] = useState(null);
  const [multiMode, setMultiMode] = useState(false);
  const [backFile, setBackFile] = useState(null);
  const [backPreview, setBackPreview] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const assignFile = (file, target) => {
    if (!file) return;
    if (file.type && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      onError("Yalnızca JPG, PNG veya WEBP formatındaki görseller desteklenir.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      onError("Görsel boyutu 10 MB sınırını aşamaz.");
      return;
    }
    onError("");
    const previewUrl = URL.createObjectURL(file);
    if (target === "front") {
      if (frontPreview && frontPreview.startsWith("blob:")) URL.revokeObjectURL(frontPreview);
      setFrontFile(file);
      setFrontPreview(previewUrl);
      setRoi(null);
    } else {
      if (backPreview && backPreview.startsWith("blob:")) URL.revokeObjectURL(backPreview);
      setBackFile(file);
      setBackPreview(previewUrl);
    }
  };

  useEffect(() => {
    if (!externalFile) return;
    assignFile(externalFile, "front");
    onClearExternalFile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalFile]);

  const runAnalysis = async (customFront = frontFile, customBack = backFile, overrideMode = mode) => {
    if (!customFront) {
      onError("Lütfen analiz için bir görsel seçin veya kamera ile çekin.");
      return;
    }
    if (multiMode && !customBack && customFront === frontFile) {
      onError("Çift yüz analizi etkin; lütfen 2. yüz fotoğrafını ekleyin veya seçeneği kapatın.");
      return;
    }

    setIsLoading(true);
    onError("");
    try {
      const useMulti = Boolean(multiMode && customBack);
      const endpoint = useMulti ? `${API_BASE_URL}/analyze-multi` : `${API_BASE_URL}/analyze`;
      const fd = new FormData();
      if (useMulti) {
        fd.append("front_file", customFront);
        fd.append("back_file", customBack);
      } else {
        fd.append("file", customFront);
      }
      fd.append("kernel_size", String(kernelSize));
      fd.append("mode", overrideMode);

      const res = await fetch(endpoint, { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Analiz tamamlanamadı.");
      onAnalysisComplete(data, {
        frontFile: customFront,
        backFile: useMulti ? customBack : null,
        multiMode: useMulti,
      });
    } catch (err) {
      onError(
        err?.message ||
          "Python API bağlantısı kurulamadı. Yerel sunucunun çalıştığını veya config.js API URL ayarını kontrol edin."
      );
    } finally {
      setIsLoading(false);
    }
  };

  const getRelativePoint = (e) => {
    const img = previewImgRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleRoiPointerDown = (e) => {
    const pt = getRelativePoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    roiStartRef.current = pt;
    setRoi({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handleRoiPointerMove = (e) => {
    const start = roiStartRef.current;
    if (!start) return;
    const pt = getRelativePoint(e);
    if (!pt) return;
    setRoi({
      x: Math.min(start.x, pt.x),
      y: Math.min(start.y, pt.y),
      w: Math.abs(pt.x - start.x),
      h: Math.abs(pt.y - start.y),
    });
  };

  const handleRoiPointerUp = () => {
    roiStartRef.current = null;
    setRoi((curr) => (curr && curr.w >= 0.04 && curr.h >= 0.04 ? curr : null));
  };

  const cropRoiToFile = () =>
    new Promise((resolve, reject) => {
      const img = previewImgRef.current;
      if (!img || !roi || !img.naturalWidth || !img.naturalHeight) {
        reject(new Error("Seçili alan kırpılamadı."));
        return;
      }
      const sx = Math.round(roi.x * img.naturalWidth);
      const sy = Math.round(roi.y * img.naturalHeight);
      const sw = Math.max(16, Math.round(roi.w * img.naturalWidth));
      const sh = Math.max(16, Math.round(roi.h * img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas bağlamı oluşturulamadı."));
        return;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("Kırpılmış görsel oluşturulamadı."));
            return;
          }
          const baseName = frontFile?.name?.replace(/\.[^.]+$/, "") || "secili_alan";
          resolve(new File([blob], `roi_${baseName}.jpg`, { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.92
      );
    });

  const handleAnalyzeRoi = async () => {
    if (!roi || roi.w < 0.04 || roi.h < 0.04) return;
    try {
      const croppedFile = await cropRoiToFile();
      await runAnalysis(croppedFile, null, mode);
    } catch (err) {
      onError(err?.message || "Seçili alan kırpılamadı.");
    }
  };

  const handleDemo = async (assetUrl, fileName, targetMode) => {
    setIsLoading(true);
    onError("");
    setRoi(null);
    if (targetMode !== mode) {
      onModeChange(targetMode);
    }
    try {
      const res = await fetch(assetUrl);
      if (!res.ok) throw new Error("Demo görseli alınamadı.");
      const blob = await res.blob();
      const file = new File([blob], fileName, { type: blob.type || "image/jpeg" });
      if (frontPreview && frontPreview.startsWith("blob:")) URL.revokeObjectURL(frontPreview);
      setFrontFile(file);
      setFrontPreview(assetUrl);
      setMultiMode(false);

      // Önce canlı FastAPI sunucusunu dene; yalnızca harici statik hostingde statik demo yedeğine geç
      try {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("kernel_size", String(kernelSize));
        fd.append("mode", targetMode);
        const apiRes = await fetch(`${API_BASE_URL}/analyze`, { method: "POST", body: fd });
        if (!apiRes.ok) throw new Error("API erişilemedi");
        const data = await apiRes.json();
        onAnalysisComplete(data, { frontFile: file, backFile: null, multiMode: false });
      } catch (apiErr) {
        if (!ALLOW_STATIC_DEMO_FALLBACK) {
          throw new Error(
            apiErr?.message || "Yerel Python API sunucusuna bağlanılamadı. Sunucunun çalıştığını kontrol edin."
          );
        }
        const staticRes = await fetch("./demos/static_results.json");
        if (!staticRes.ok) throw new Error("Statik demo verisi bulunamadı.");
        const staticMap = await staticRes.json();
        const fallback = staticMap[fileName];
        if (!fallback) throw new Error("Bu örnek için statik demo kaydı bulunamadı.");
        onAnalysisComplete({ ...fallback, static_demo: true }, { frontFile: file, backFile: null, multiMode: false });
      }
    } catch (err) {
      onError(err?.message || "Demo görseli yüklenemedi.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const dropped = e.dataTransfer?.files?.[0];
          if (dropped) assignFile(dropped, "front");
        }}
        className={`rounded-2xl border-2 border-dashed p-5 transition ${
          isDragging
            ? "border-[#155E3D] bg-[#155E3D]/5"
            : "border-[#D6DCD8] bg-[#F6F7F4]/70 hover:border-[#155E3D]/50"
        }`}
      >
        <div className="grid gap-5 md:grid-cols-[1.25fr_1fr] md:items-center">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#155E3D]/20 bg-[#155E3D]/8 px-2.5 py-1 text-[11px] font-semibold text-[#155E3D]">
              <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
              JPG · PNG · WEBP (Maks. 10 MB)
            </span>
            <div>
              <h3 className="text-base font-semibold text-[#111815]">
                Fotoğraf Yükle veya Mobil Kamera ile Çek
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#525B56]">
                Görseli sürükleyip bırakın, galeriden seçin veya telefon kamerasını doğrudan açın.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor={frontInputId}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#D6DCD8] bg-white px-3.5 py-2 text-xs font-semibold text-[#111815] transition hover:border-[#155E3D]"
              >
                <ImagePlus className="h-4 w-4 text-[#155E3D]" aria-hidden="true" />
                Galeriden Seç
              </label>
              <input
                id={frontInputId}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => assignFile(e.target.files?.[0], "front")}
              />

              {/* Mobilde yerel kamera açılır; masaüstünde doğrudan Canlı Kamera Tarama (HUD) sekmesine geçer */}
              {isMobile ? (
                <>
                  <label
                    htmlFor={mobileCameraId}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#155E3D] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#114B31]"
                  >
                    <Smartphone className="h-4 w-4" aria-hidden="true" />
                    Mobil Kamera ile Çek
                  </label>
                  <input
                    id={mobileCameraId}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="sr-only"
                    onChange={(e) => assignFile(e.target.files?.[0], "front")}
                  />
                </>
              ) : (
                <button
                  type="button"
                  onClick={onOpenLiveCamera}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#155E3D] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#114B31]"
                >
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                  Mobil Kamera ile Çek
                </button>
              )}

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#525B56]">
                <input
                  type="checkbox"
                  checked={multiMode}
                  onChange={(e) => setMultiMode(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#155E3D]"
                />
                <Layers className="h-3.5 w-3.5 text-[#B45309]" aria-hidden="true" />
                2. Yüz (Arka Taraf) Ekle
              </label>
            </div>
          </div>

          <div className="space-y-2">
            {frontPreview && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                {roi && roi.w >= 0.04 && roi.h >= 0.04 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={handleAnalyzeRoi}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#155E3D] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#114B31] disabled:opacity-50"
                    >
                      <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                      Seçili Alanı Analiz Et
                    </button>
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => setRoi(null)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D6DCD8] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#525B56] transition hover:text-[#111815]"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                      Seçimi Temizle (Tam Görsel)
                    </button>
                  </div>
                ) : (
                  <p className="inline-flex items-center gap-1 text-[11px] text-[#525B56]">
                    <Crop className="h-3 w-3 text-[#155E3D]" aria-hidden="true" />
                    İsteğe bağlı: Belirli bir bölge için görsel üzerinde sürükleyip alan seçin.
                  </p>
                )}
              </div>
            )}

            <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl border border-[#E5E7EB] bg-white p-1">
              {frontPreview ? (
                <div
                  onPointerDown={handleRoiPointerDown}
                  onPointerMove={handleRoiPointerMove}
                  onPointerUp={handleRoiPointerUp}
                  onPointerCancel={handleRoiPointerUp}
                  className="relative inline-block max-h-full max-w-full cursor-crosshair touch-none select-none overflow-hidden rounded-lg"
                >
                  <img
                    ref={previewImgRef}
                    src={frontPreview}
                    alt="Seçilen ön yüz görsel önizlemesi"
                    draggable={false}
                    className="block max-h-[220px] w-auto max-w-full object-contain sm:max-h-[250px]"
                  />
                  {roi && roi.w > 0.01 && roi.h > 0.01 && (
                    <div
                      aria-hidden="true"
                      style={{
                        left: `${roi.x * 100}%`,
                        top: `${roi.y * 100}%`,
                        width: `${roi.w * 100}%`,
                        height: `${roi.h * 100}%`,
                        boxShadow: "0 0 0 9999px rgba(17, 24, 21, 0.42)",
                      }}
                      className="pointer-events-none absolute border-2 border-dashed border-emerald-400 bg-emerald-400/10"
                    />
                  )}
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center p-4 text-center text-xs text-[#525B56]">
                  Ön yüz önizlemesi burada görünür
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {multiMode && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
          <div className="grid gap-4 md:grid-cols-[1.25fr_1fr] md:items-center">
            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-[#111815]">2. Fotoğraf — Arka Yüz Görseli</h4>
              <p className="text-xs text-[#525B56]">
                Tek yüz 2B sınırlılığını aşmak için arka yüzü ekleyin; sistem iki yüzün ortalama hasarını hesaplar.
              </p>
              <div className="flex items-center gap-2">
                <label
                  htmlFor={backInputId}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#D6DCD8] bg-white px-3 py-2 text-xs font-semibold text-[#111815] hover:border-[#B45309]"
                >
                  <ImagePlus className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
                  Arka Yüz Seç
                </label>
                <input
                  id={backInputId}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => assignFile(e.target.files?.[0], "back")}
                />
                {backFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setBackFile(null);
                      setBackPreview("");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-2 text-xs text-[#525B56] hover:text-[#B91C1C]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Temizle
                  </button>
                )}
              </div>
            </div>
            <div className="aspect-[4/3] w-full overflow-hidden rounded-xl border border-amber-200/80 bg-white">
              {backPreview ? (
                <img
                  src={backPreview}
                  alt="Seçilen arka yüz görsel önizlemesi"
                  width={400}
                  height={300}
                  className="h-full w-full object-contain"
                />
              ) : (
                <div className="flex h-full items-center justify-center p-4 text-xs text-[#525B56]">
                  Arka yüz önizlemesi
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] bg-[#F6F7F4] p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2 sm:space-y-0">
          <span className="block text-xs font-semibold text-[#525B56] sm:inline">Hızlı Demo:</span>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            <button
              type="button"
              disabled={isLoading}
              onClick={() =>
                handleDemo(
                  DEMO_SAMPLES.healthyLeaf.url,
                  DEMO_SAMPLES.healthyLeaf.fileName,
                  DEMO_SAMPLES.healthyLeaf.mode
                )
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#155E3D]/25 bg-white px-2.5 py-2 text-xs font-medium text-[#155E3D] transition hover:bg-[#155E3D]/8 disabled:opacity-50 sm:py-1.5"
            >
              <Leaf className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Sağlıklı Yaprak
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() =>
                handleDemo(
                  DEMO_SAMPLES.diseasedLeaf.url,
                  DEMO_SAMPLES.diseasedLeaf.fileName,
                  DEMO_SAMPLES.diseasedLeaf.mode
                )
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-2 text-xs font-medium text-[#B91C1C] transition hover:bg-red-50 disabled:opacity-50 sm:py-1.5"
            >
              <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Lekeli Yaprak
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() =>
                handleDemo(
                  DEMO_SAMPLES.healthyFruit.url,
                  DEMO_SAMPLES.healthyFruit.fileName,
                  DEMO_SAMPLES.healthyFruit.mode
                )
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#0F766E]/30 bg-white px-2.5 py-2 text-xs font-medium text-[#0F766E] transition hover:bg-[#0F766E]/8 disabled:opacity-50 sm:py-1.5"
            >
              <Apple className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Sağlıklı Meyve
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() =>
                handleDemo(
                  DEMO_SAMPLES.diseasedFruit.url,
                  DEMO_SAMPLES.diseasedFruit.fileName,
                  DEMO_SAMPLES.diseasedFruit.mode
                )
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-200 bg-white px-2.5 py-2 text-xs font-medium text-[#B45309] transition hover:bg-amber-50 disabled:opacity-50 sm:py-1.5"
            >
              <Apple className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Hastalıklı Meyve
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={!frontFile || isLoading}
          onClick={() => runAnalysis()}
          className="inline-flex items-center gap-2 rounded-xl bg-[#111815] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#155E3D] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {isLoading ? "Analiz Ediliyor..." : multiMode ? "Çift Yüz Analizi Başlat" : "Analizi Başlat"}
        </button>
      </div>
    </div>
  );
}
