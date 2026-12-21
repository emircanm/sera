import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ArrowLeftRight, Camera, CameraOff, Crosshair, Flashlight, RefreshCw, Scan, Smartphone, Sparkles, Video } from "lucide-react";
import { API_BASE_URL } from "../config";

const BOX_STYLES = {
  high: { stroke: "#B91C1C", fill: "rgba(185, 28, 28, 0.16)" },
  medium: { stroke: "#B45309", fill: "rgba(180, 83, 9, 0.14)" },
  low: { stroke: "#0F766E", fill: "rgba(15, 118, 110, 0.12)" },
};

const FOCUS_PRESETS = [
  { label: "Küçük", value: 45 },
  { label: "Orta", value: 60 },
  { label: "Büyük", value: 80 },
];

function getFocusBoxRect(width, height, scalePct = 60) {
  const ratio = Math.min(0.9, Math.max(0.35, scalePct / 100));
  const side = Math.round(Math.min(width, height) * ratio);
  return {
    x: Math.round((width - side) / 2),
    y: Math.round((height - side) / 2),
    w: side,
    h: side,
  };
}

export default function CameraScanner({
  mode,
  kernelSize,
  onAutoModeChange,
  onManualModeChange,
  onAnalysisComplete,
  onMobilePhotoSelected,
  onError,
}) {
  const mobileCaptureId = useId();
  const videoRef = useRef(null);
  const hudCanvasRef = useRef(null);
  const captureCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const inFlightRef = useRef(false);
  const modeStreakRef = useRef({ type: null, count: 0 });
  const feedbackTimerRef = useRef(null);

  const isStreamSupported =
    typeof window !== "undefined" &&
    window.isSecureContext &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  const [facingMode, setFacingMode] = useState("environment");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraNotice, setCameraNotice] = useState("");
  const [liveScan, setLiveScan] = useState(false);
  const [focusBoxEnabled, setFocusBoxEnabled] = useState(true);
  const [focusScale, setFocusScale] = useState(60);
  const [modeFeedback, setModeFeedback] = useState("");
  const [isCapturing, setIsCapturing] = useState(false);
  const [liveMetrics, setLiveMetrics] = useState(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setLiveScan(false);
    setLiveMetrics(null);
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  const startCamera = useCallback(
    async (targetFacing = facingMode) => {
      setCameraNotice("");
      if (!isStreamSupported) {
        setCameraNotice(
          "Canlı tarayıcı akışı yalnızca HTTPS veya localhost üzerinde açılır. Aşağıdaki 'Mobil Fotoğraf Çek' butonuyla doğrudan cihaz kamerasını kullanabilirsiniz."
        );
        return;
      }

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: targetFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        const caps = typeof track?.getCapabilities === "function" ? track.getCapabilities() : null;
        setTorchSupported(Boolean(caps?.torch));
        setTorchOn(false);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraActive(true);
      } catch (err) {
        setCameraActive(false);
        setLiveScan(false);
        if (err?.name === "NotAllowedError") {
          setCameraNotice(
            "Kamera izni verilmedi. Tarayıcı ayarlarından izin verebilir veya doğrudan 'Mobil Fotoğraf Çek' butonunu kullanabilirsiniz."
          );
        } else {
          setCameraNotice(
            "Canlı kamera başlatılamadı. Tek tıkla 'Mobil Fotoğraf Çek' seçeneğiyle analiz yapabilirsiniz."
          );
        }
      }
    },
    [facingMode, isStreamSupported]
  );

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const handleDetectedBadgeClick = (detectedType) => {
    if (detectedType !== "leaf" && detectedType !== "fruit") return;
    onManualModeChange?.(detectedType);
    const msg = detectedType === "fruit" ? "Meyve moduna geçildi" : "Yaprak moduna geçildi";
    setModeFeedback(msg);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => {
      setModeFeedback("");
      feedbackTimerRef.current = null;
    }, 2400);
  };

  const drawHud = useCallback(
    (bboxes = [], usedRoi = focusBoxEnabled, usedScale = focusScale) => {
      const canvas = hudCanvasRef.current;
      if (!canvas) return;
      const width = canvas.clientWidth || 640;
      const height = canvas.clientHeight || 360;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      if (focusBoxEnabled) {
        const box = getFocusBoxRect(width, height, focusScale);
        // Odak kutusu dışındaki arka planı hafifçe karart
        ctx.fillStyle = "rgba(10, 31, 22, 0.42)";
        ctx.fillRect(0, 0, width, box.y);
        ctx.fillRect(0, box.y + box.h, width, height - (box.y + box.h));
        ctx.fillRect(0, box.y, box.x, box.h);
        ctx.fillRect(box.x + box.w, box.y, width - (box.x + box.w), box.h);

        ctx.save();
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
        ctx.lineWidth = 1.25;
        ctx.strokeRect(box.x, box.y, box.w, box.h);
        ctx.restore();

        const cLen = Math.round(box.w * 0.14);
        ctx.strokeStyle = liveScan ? "#6EE7B7" : "rgba(255, 255, 255, 0.9)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(box.x, box.y + cLen);
        ctx.lineTo(box.x, box.y);
        ctx.lineTo(box.x + cLen, box.y);
        ctx.moveTo(box.x + box.w - cLen, box.y);
        ctx.lineTo(box.x + box.w, box.y);
        ctx.lineTo(box.x + box.w, box.y + cLen);
        ctx.moveTo(box.x, box.y + box.h - cLen);
        ctx.lineTo(box.x, box.y + box.h);
        ctx.lineTo(box.x + cLen, box.y + box.h);
        ctx.moveTo(box.x + box.w - cLen, box.y + box.h);
        ctx.lineTo(box.x + box.w, box.y + box.h);
        ctx.lineTo(box.x + box.w, box.y + box.h - cLen);
        ctx.stroke();

        // Etiketi odak kutusunun alt kenarına yerleştirerek üst bilgiyle çakışmayı önle
        const labelW = 104;
        const labelY = Math.min(height - 22, box.y + box.h + 4);
        ctx.fillStyle = "rgba(10, 31, 22, 0.78)";
        ctx.fillRect(box.x + box.w / 2 - labelW / 2, labelY, labelW, 18);
        ctx.fillStyle = "#A7F3D0";
        ctx.font = "600 10px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`ODAK ALANI %${focusScale}`, box.x + box.w / 2, labelY + 12.5);
        ctx.textAlign = "start";
      } else {
        // Tam kadraj mimari köşe odak çizgileri
        const pad = Math.min(width, height) * 0.08;
        const len = Math.min(width, height) * 0.09;
        ctx.strokeStyle = liveScan ? "rgba(255, 255, 255, 0.92)" : "rgba(255, 255, 255, 0.55)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pad, pad + len);
        ctx.lineTo(pad, pad);
        ctx.lineTo(pad + len, pad);
        ctx.moveTo(width - pad - len, pad);
        ctx.lineTo(width - pad, pad);
        ctx.lineTo(width - pad, pad + len);
        ctx.moveTo(pad, height - pad - len);
        ctx.lineTo(pad, height - pad);
        ctx.lineTo(pad + len, height - pad);
        ctx.moveTo(width - pad - len, height - pad);
        ctx.lineTo(width - pad, height - pad);
        ctx.lineTo(width - pad, height - pad - len);
        ctx.stroke();
      }

      const base = usedRoi ? getFocusBoxRect(width, height, usedScale) : { x: 0, y: 0, w: width, h: height };
      for (const box of bboxes.slice(0, 8)) {
        const st = BOX_STYLES[box.severity] || BOX_STYLES.medium;
        const bx = base.x + box.x * base.w;
        const by = base.y + box.y * base.h;
        const bw = box.w * base.w;
        const bh = box.h * base.h;
        ctx.fillStyle = st.fill;
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = st.stroke;
        ctx.lineWidth = 1.75;
        ctx.strokeRect(bx, by, bw, bh);

        const tag = `#${box.id ?? ""}`;
        if (tag !== "#") {
          ctx.fillStyle = st.stroke;
          ctx.fillRect(bx, Math.max(0, by - 18), 26, 18);
          ctx.fillStyle = "#FFFFFF";
          ctx.font = "600 11px system-ui, sans-serif";
          ctx.fillText(tag, bx + 5, Math.max(13, by - 5));
        }
      }
    },
    [liveScan, focusBoxEnabled, focusScale]
  );

  useEffect(() => {
    drawHud(
      liveMetrics?.bboxes || [],
      liveMetrics?._usedRoi ?? focusBoxEnabled,
      liveMetrics?._roiScale ?? focusScale
    );
  }, [liveMetrics, cameraActive, focusBoxEnabled, focusScale, drawHud]);

  const captureBlob = useCallback(
    (useFocusBox = focusBoxEnabled, scalePct = focusScale) => {
      return new Promise((resolve) => {
        const video = videoRef.current;
        if (!video || video.readyState < 2 || !video.videoWidth) {
          resolve(null);
          return;
        }
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const cw = video.clientWidth || 640;
        const ch = video.clientHeight || 360;
        const coverScale = Math.max(cw / vw, ch / vh);
        const visW = cw / coverScale;
        const visH = ch / coverScale;
        const visX = (vw - visW) / 2;
        const visY = (vh - visH) / 2;

        let sx = visX;
        let sy = visY;
        let sw = visW;
        let sh = visH;
        if (useFocusBox) {
          const rect = getFocusBoxRect(cw, ch, scalePct);
          sx = visX + (rect.x / cw) * visW;
          sy = visY + (rect.y / ch) * visH;
          sw = (rect.w / cw) * visW;
          sh = (rect.h / ch) * visH;
        }

        const offscreen = captureCanvasRef.current || document.createElement("canvas");
        captureCanvasRef.current = offscreen;
        const maxSide = useFocusBox ? 640 : 800;
        const scale = Math.min(1, maxSide / Math.max(sw, sh));
        offscreen.width = Math.max(64, Math.round(sw * scale));
        offscreen.height = Math.max(64, Math.round(sh * scale));
        const ctx = offscreen.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, offscreen.width, offscreen.height);
        offscreen.toBlob((blob) => resolve(blob), "image/jpeg", 0.86);
      });
    },
    [focusBoxEnabled, focusScale]
  );

  useEffect(() => {
    modeStreakRef.current = { type: null, count: 0 };
    if (!cameraActive || !liveScan) {
      setLiveMetrics(null);
      return;
    }
    const timer = window.setInterval(async () => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        const usedRoi = focusBoxEnabled;
        const usedScale = focusScale;
        const blob = await captureBlob(usedRoi, usedScale);
        if (!blob) return;
        const fd = new FormData();
        fd.append("file", blob, "live-frame.jpg");
        fd.append("kernel_size", String(kernelSize));
        fd.append("mode", mode);
        const res = await fetch(`${API_BASE_URL}/analyze-frame`, { method: "POST", body: fd });
        if (!res.ok) return;
        const data = await res.json();
        setLiveMetrics({ ...data, _usedRoi: usedRoi, _roiScale: usedScale });

        // Üst üste 2 kare boyunca tutarlı tür algılanırsa otomatik moda geç (unknown değişmez)
        const det = data?.detected_type;
        if ((det === "leaf" || det === "fruit") && det !== mode) {
          const prev = modeStreakRef.current;
          const nextCount = prev.type === det ? prev.count + 1 : 1;
          modeStreakRef.current = { type: det, count: nextCount };
          if (nextCount >= 2) {
            modeStreakRef.current = { type: null, count: 0 };
            onAutoModeChange?.(det);
          }
        } else {
          modeStreakRef.current = { type: null, count: 0 };
        }
      } catch {
        // Canlı akışta tek kare hatası arayüzü kesmez
      } finally {
        inFlightRef.current = false;
      }
    }, 900);
    return () => window.clearInterval(timer);
  }, [cameraActive, liveScan, kernelSize, mode, focusBoxEnabled, focusScale, captureBlob, onAutoModeChange]);

  const handleCaptureDetailed = async () => {
    setIsCapturing(true);
    onError("");
    try {
      const blob = await captureBlob();
      if (!blob) throw new Error("Kare yakalanamadı. Kameranın açık olduğundan emin olun.");
      const fd = new FormData();
      fd.append("file", blob, "captured-frame.jpg");
      fd.append("kernel_size", String(kernelSize));
      fd.append("mode", mode);
      const res = await fetch(`${API_BASE_URL}/analyze`, { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Kare analizi tamamlanamadı.");
      onAnalysisComplete(data, { frontFile: blob, backFile: null, multiMode: false });
    } catch (err) {
      onError(err?.message || "Python API sunucusuna bağlanılamadı.");
    } finally {
      setIsCapturing(false);
    }
  };

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
      setTorchOn(false);
    }
  };

  const handleMobileFallbackFile = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      onMobilePhotoSelected(file);
    }
    e.target.value = "";
  };

  return (
    <div className="space-y-3">
      {/* Ayrı, çakışmasız canlı HUD durum şeridi */}
      {cameraActive && (liveMetrics || modeFeedback) && (
        <div
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#155E3D]/25 bg-[#111815] px-3.5 py-2 text-xs text-white"
        >
          <div className="flex flex-wrap items-center gap-2">
            {liveMetrics && (
              <>
                <span
                  className={`h-2 w-2 rounded-full ${
                    liveMetrics.damage_percentage >= 12
                      ? "bg-red-400"
                      : liveMetrics.damage_percentage >= 3
                        ? "bg-amber-400"
                        : "bg-emerald-400"
                  }`}
                />
                <span className="font-semibold">Hasar: %{liveMetrics.damage_percentage}</span>
                <span className="text-white/80">· {liveMetrics.severity_class}</span>
                {(liveMetrics.detected_type === "leaf" || liveMetrics.detected_type === "fruit") && (
                  <button
                    type="button"
                    onClick={() => handleDetectedBadgeClick(liveMetrics.detected_type)}
                    title="Algılanan moda geçmek için tıklayın"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-emerald-300/40 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/35 hover:text-white"
                  >
                    <span>Algılanan: {liveMetrics.detected_type === "leaf" ? "Yaprak" : "Meyve"}</span>
                    <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
                <span className="text-white/60">({liveMetrics.processing_time_ms} ms)</span>
              </>
            )}
          </div>
          {modeFeedback && (
            <span className="rounded-md bg-emerald-400/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
              {modeFeedback}
            </span>
          )}
        </div>
      )}

      <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#16211C]">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`h-full w-full object-cover ${cameraActive ? "opacity-100" : "opacity-0"}`}
        />
        <canvas
          ref={hudCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        />

        {cameraActive && liveScan && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="sera-scanline h-0.5 w-full bg-gradient-to-r from-transparent via-emerald-300 to-transparent" />
          </div>
        )}

        {!cameraActive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-emerald-200">
              {!isStreamSupported || cameraNotice ? (
                <Smartphone className="h-6 w-6" aria-hidden="true" />
              ) : (
                <Camera className="h-6 w-6" aria-hidden="true" />
              )}
            </div>
            <p className="max-w-md text-sm font-medium text-white/90">
              {cameraNotice ||
                (!isStreamSupported
                  ? "Tarayıcı canlı akışı için HTTPS gerekir; mobil cihazlarda doğrudan kamera çekimiyle anında analiz yapabilirsiniz."
                  : "Yaprağı veya meyveyi kadraja alıp gerçek zamanlı OpenCV HUD taramasını başlatın.")}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              {isStreamSupported && (
                <button
                  type="button"
                  onClick={() => startCamera(facingMode)}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-[#111815] transition hover:bg-[#F6F7F4]"
                >
                  <Video className="h-4 w-4 text-[#155E3D]" aria-hidden="true" />
                  Canlı Kamerayı Başlat
                </button>
              )}
              <label
                htmlFor={mobileCaptureId}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#155E3D] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#114B31]"
              >
                <Smartphone className="h-4 w-4" aria-hidden="true" />
                Mobil Fotoğraf Çek
              </label>
              <input
                id={mobileCaptureId}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={handleMobileFallbackFile}
              />
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-[#F6F7F4] p-3">
        <div className="flex flex-wrap items-center gap-2">
          {cameraActive ? (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-[#B91C1C] transition hover:bg-red-100"
            >
              <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
              Durdur
            </button>
          ) : (
            <button
              type="button"
              onClick={() => startCamera(facingMode)}
              disabled={!isStreamSupported}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#111815] transition hover:border-[#155E3D]/40 disabled:opacity-45"
            >
              <Camera className="h-3.5 w-3.5 text-[#155E3D]" aria-hidden="true" />
              Kamerayı Aç
            </button>
          )}

          <button
            type="button"
            disabled={!isStreamSupported}
            onClick={async () => {
              const next = facingMode === "environment" ? "user" : "environment";
              setFacingMode(next);
              if (cameraActive) await startCamera(next);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#525B56] transition hover:text-[#111815] disabled:opacity-45"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {facingMode === "environment" ? "Arka Kamera" : "Ön Kamera"}
          </button>

          {cameraActive && torchSupported && (
            <button
              type="button"
              onClick={handleToggleTorch}
              aria-pressed={torchOn}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                torchOn
                  ? "border-amber-300 bg-amber-50 text-[#B45309]"
                  : "border-[#E5E7EB] bg-white text-[#525B56] hover:text-[#111815]"
              }`}
            >
              <Flashlight className="h-3.5 w-3.5" aria-hidden="true" />
              {torchOn ? "Flaş Açık" : "Flaş"}
            </button>
          )}

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#111815]">
            <input
              type="checkbox"
              checked={liveScan}
              disabled={!cameraActive}
              onChange={(e) => setLiveScan(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#155E3D]"
            />
            <Scan className="h-3.5 w-3.5 text-[#155E3D]" aria-hidden="true" />
            Canlı HUD Taraması
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#111815]">
            <input
              type="checkbox"
              checked={focusBoxEnabled}
              onChange={(e) => setFocusBoxEnabled(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#155E3D]"
            />
            <Crosshair className="h-3.5 w-3.5 text-[#155E3D]" aria-hidden="true" />
            Odak Kutusu (Arka Planı Yoksay)
          </label>
        </div>

        <button
          type="button"
          disabled={!cameraActive || isCapturing}
          onClick={handleCaptureDetailed}
          className="inline-flex items-center gap-2 rounded-xl bg-[#111815] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#155E3D] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {isCapturing ? "Analiz Ediliyor..." : "Kareyi Yakala ve Detaylı Analiz"}
        </button>
      </div>

      {focusBoxEnabled && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#525B56]">Odak Boyutu:</span>
            <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-[#F6F7F4] p-0.5">
              {FOCUS_PRESETS.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setFocusScale(preset.value)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    focusScale === preset.value
                      ? "bg-[#155E3D] text-white"
                      : "text-[#525B56] hover:text-[#111815]"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-1 items-center gap-2.5 sm:max-w-xs">
            <input
              type="range"
              min={35}
              max={90}
              step={5}
              value={focusScale}
              aria-label="Odak kutusu boyutu"
              onChange={(e) => setFocusScale(Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer accent-[#155E3D]"
            />
            <span className="w-9 text-right font-semibold text-[#111815]">%{focusScale}</span>
          </div>
        </div>
      )}
    </div>
  );
}
