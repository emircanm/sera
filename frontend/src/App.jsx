import { useCallback, useEffect, useRef, useState } from "react";
import {
  Apple,
  ArrowDownRight,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ExternalLink,
  ImageUp,
  Leaf,
  WifiOff,
} from "lucide-react";
import { ANALYSIS_MODES, API_BASE_URL, GITHUB_REPO_URL, KERNEL_OPTIONS } from "./config";
import LandingCover from "./components/LandingCover";
import CameraScanner from "./components/CameraScanner";
import ImageUploader from "./components/ImageUploader";
import ReportPanel from "./components/ReportPanel";
import PipelineSection from "./components/PipelineSection";
import GithubSetupSection from "./components/GithubSetupSection";

const STUDIO_HASHES = new Set(["#analiz", "#nasil-calisir", "#kurulum"]);

function hasStudioHash() {
  if (typeof window === "undefined") return false;
  return STUDIO_HASHES.has(window.location.hash.toLowerCase());
}

export default function App() {
  const [view, setView] = useState(() => (hasStudioHash() ? "studio" : "landing"));
  const [isTransitioning, setIsTransitioning] = useState(false);
  const transitionTimerRef = useRef(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  const [activeTab, setActiveTab] = useState("upload");
  const [mode, setMode] = useState("leaf");
  const [kernelSize, setKernelSize] = useState(5);
  const [report, setReport] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [capturedMobileFile, setCapturedMobileFile] = useState(null);
  const [isRetryingMode, setIsRetryingMode] = useState(false);
  const lastSourceRef = useRef(null);
  const manualModeLockUntilRef = useRef(0);
  const [apiStatus, setApiStatus] = useState({
    checked: false,
    online: false,
    cnnLoaded: false,
  });

  useEffect(() => {
    let mounted = true;
    fetch(`${API_BASE_URL}/health`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => {
        if (!mounted) return;
        setApiStatus({
          checked: true,
          online: data?.status === "ok",
          cnnLoaded: Boolean(data?.cnn_model_loaded),
        });
      })
      .catch(() => {
        if (!mounted) return;
        setApiStatus({ checked: true, online: false, cnnLoaded: false });
      });
    return () => {
      mounted = false;
    };
  }, []);

  const startTransitionLock = useCallback(() => {
    setIsTransitioning(true);
    if (transitionTimerRef.current) {
      window.clearTimeout(transitionTimerRef.current);
    }
    transitionTimerRef.current = window.setTimeout(() => {
      setIsTransitioning(false);
      transitionTimerRef.current = null;
    }, 520);
  }, []);

  const enterStudio = useCallback(() => {
    if (viewRef.current === "studio") return;
    if (!hasStudioHash()) {
      window.history.pushState(null, "", `${window.location.pathname}${window.location.search}#analiz`);
    }
    startTransitionLock();
    setView("studio");
  }, [startTransitionLock]);

  const returnToLanding = useCallback(() => {
    if (viewRef.current === "landing") return;
    window.scrollTo({ top: 0, behavior: "auto" });
    if (window.location.hash) {
      window.history.pushState(null, "", `${window.location.pathname}${window.location.search}`);
    }
    startTransitionLock();
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setView("landing");
      });
    });
  }, [startTransitionLock]);

  useEffect(() => {
    const syncViewFromUrl = () => {
      const targetStudio = hasStudioHash();
      if (targetStudio && viewRef.current !== "studio") {
        startTransitionLock();
        setView("studio");
      } else if (!targetStudio && viewRef.current !== "landing") {
        window.scrollTo({ top: 0, behavior: "auto" });
        startTransitionLock();
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            setView("landing");
          });
        });
      }
    };
    window.addEventListener("hashchange", syncViewFromUrl);
    window.addEventListener("popstate", syncViewFromUrl);
    return () => {
      window.removeEventListener("hashchange", syncViewFromUrl);
      window.removeEventListener("popstate", syncViewFromUrl);
      if (transitionTimerRef.current) {
        window.clearTimeout(transitionTimerRef.current);
      }
    };
  }, [startTransitionLock]);

  useEffect(() => {
    document.body.style.overflow = view === "landing" || isTransitioning ? "hidden" : "";
    const themeColor = view === "landing" ? "#0a1f16" : "#f7f9f7";
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", themeColor);
    }
    document.documentElement.style.backgroundColor = themeColor;
    document.body.style.backgroundColor = themeColor;
    return () => {
      document.body.style.overflow = "";
    };
  }, [view, isTransitioning]);

  const handleManualModeChange = useCallback((nextMode) => {
    manualModeLockUntilRef.current = Date.now() + 10_000;
    setMode(nextMode);
  }, []);

  const handleAutoModeChange = useCallback((nextMode) => {
    if (Date.now() < manualModeLockUntilRef.current) return;
    setMode(nextMode);
  }, []);

  const handleAnalysisComplete = useCallback((data, sourceMeta) => {
    setReport(data);
    if (sourceMeta?.frontFile) {
      lastSourceRef.current = sourceMeta;
    }
  }, []);

  const handleSwitchModeAndRetry = useCallback(
    async (targetMode) => {
      setMode(targetMode);
      const saved = lastSourceRef.current;
      if (!saved?.frontFile) return;

      setIsRetryingMode(true);
      setErrorMessage("");
      try {
        const useMulti = Boolean(saved.multiMode && saved.backFile);
        const endpoint = useMulti ? `${API_BASE_URL}/analyze-multi` : `${API_BASE_URL}/analyze`;
        const fd = new FormData();
        if (useMulti) {
          fd.append("front_file", saved.frontFile);
          fd.append("back_file", saved.backFile);
        } else {
          fd.append("file", saved.frontFile, saved.frontFile.name || "captured-frame.jpg");
        }
        fd.append("kernel_size", String(kernelSize));
        fd.append("mode", targetMode);

        const res = await fetch(endpoint, { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Yeniden analiz tamamlanamadı.");
        setReport(data);
      } catch (err) {
        setErrorMessage(err?.message || "Python API bağlantısı kurulamadı.");
      } finally {
        setIsRetryingMode(false);
      }
    },
    [kernelSize]
  );

  const currentYear = new Date().getFullYear();
  const isStudioSettled = view === "studio" && !isTransitioning;

  return (
    <div
      className={`relative min-h-[100dvh] overflow-x-hidden text-[#111815] ${
        view === "landing" ? "bg-[#0a1f16]" : "bg-[#f7f9f7]"
      }`}
    >
      {/* 1. Panel: Tam Ekran Botanik Giriş (Landing Cover) */}
      <LandingCover
        isActive={view === "landing"}
        onEnterStudio={enterStudio}
        currentYear={currentYear}
      />

      {/* 2. Panel: Mevcut S.E.R.A. Analiz Stüdyosu (Geçiş bitince normal akış ve sticky korunur) */}
      <div
        aria-hidden={view !== "studio"}
        inert={view !== "studio" ? "" : undefined}
        className={`flex min-h-[100dvh] flex-col bg-[#f7f9f7] text-[#111815] ${
          isStudioSettled
            ? "relative"
            : `sera-panel-transition fixed inset-0 z-30 h-[100dvh] overflow-hidden ${
                view === "studio" ? "translate-x-0" : "translate-x-full pointer-events-none"
              }`
        }`}
      >
      {/* TERRA Stili Minimal Yüzen Üst Menü (Safe-Area destekli) */}
      <header className="sticky top-0 z-30 border-b border-[#E5E7EB]/80 bg-[#f7f9f7]/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={returnToLanding}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D6DCD8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#525B56] transition hover:border-[#155E3D] hover:text-[#155E3D]"
              aria-label="Giriş ekranına dön"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Giriş</span>
            </button>

            <a href="#analiz" className="flex items-center gap-2.5">
              <svg
                viewBox="0 0 36 36"
                className="h-9 w-9 shrink-0"
                role="img"
                aria-label="S.E.R.A. logosu"
              >
                <rect width="36" height="36" rx="10" fill="#155E3D" />
                <path d="M26 10C17 10 10 17 10 26c9 0 16-7 16-16Z" fill="#F6F7F4" />
                <path
                  d="M10 26 21 15"
                  stroke="#155E3D"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </svg>
              <div className="leading-tight">
                <span className="block text-sm font-bold tracking-tight text-[#111815]">
                  S.E.R.A.
                </span>
                <span className="block text-[10px] font-medium tracking-wide text-[#525B56]">
                  EUSoft&amp;Design
                </span>
              </div>
            </a>
          </div>

          <nav aria-label="Ana menü" className="hidden items-center gap-6 md:flex">
            <a
              href="#analiz"
              className="text-xs font-semibold text-[#525B56] transition hover:text-[#155E3D]"
            >
              Analiz Aracı
            </a>
            <a
              href="#nasil-calisir"
              className="text-xs font-semibold text-[#525B56] transition hover:text-[#155E3D]"
            >
              Nasıl Çalışır?
            </a>
            <a
              href="#kurulum"
              className="text-xs font-semibold text-[#525B56] transition hover:text-[#155E3D]"
            >
              Kurulum ve GitHub
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden items-center gap-1.5 rounded-xl border border-[#D6DCD8] bg-white px-3 py-2 text-xs font-semibold text-[#111815] transition hover:border-[#155E3D] hover:text-[#155E3D] sm:inline-flex"
            >
              GitHub (emircanm/sera)
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <a
              href="#analiz"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#111815] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#155E3D]"
            >
              Analize Başla
              <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* 1. Hero & Aydınlık Sera Çerçevesi (TERRA + JungleMind Füzyonu) */}
        <section className="mx-auto max-w-6xl px-4 pb-8 pt-10 sm:px-6 sm:pt-14">
          <div className="max-w-3xl space-y-4">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#155E3D]/20 bg-white px-3.5 py-1 text-xs font-semibold text-[#155E3D]">
              Dijital Görüntü Çözümleme • Açıklanabilir OpenCV + CNN
            </span>
            <h1 className="text-3xl font-bold tracking-tight text-[#111815] sm:text-5xl sm:leading-[1.12]">
              Bitki hasarını piksel düzeyinde görün, riski erken yakalayın.
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-[#525B56] sm:text-base">
              Dış ücretli bulut API&apos;lerine bağlı kalmadan milisaniyeler içinde çalışan açıklanabilir görüntü işleme motoru. Yaprak nekroz/kloroz ve meyve yüzey analizini 5 aşamalı görsel kanıtla sunar.
            </p>
          </div>

          {/* Botanik Doku Bandı + TERRA Yarı Saydam 3 Telemetri Kartı */}
          <div className="sera-botanical-band relative mt-8 overflow-hidden rounded-3xl border border-[#155E3D]/25 p-5 shadow-sm sm:p-7">
            <svg
              aria-hidden="true"
              viewBox="0 0 800 180"
              className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
              preserveAspectRatio="none"
            >
              <path
                d="M0 150 Q220 40 420 120 T800 50"
                fill="none"
                stroke="#A7F3D0"
                strokeWidth="1.5"
              />
              <path
                d="M0 175 Q260 85 480 145 T800 95"
                fill="none"
                stroke="#6EE7B7"
                strokeWidth="1"
              />
            </svg>

            <div className="relative grid gap-3.5 md:grid-cols-3">
              <div className="rounded-2xl border border-white/20 bg-white/10 p-4 text-white backdrop-blur-md">
                <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-200">
                  İşlem Hattı
                </p>
                <p className="mt-1 text-sm font-bold">5 Aşamalı OpenCV + Keras</p>
                <p className="mt-0.5 text-xs text-white/75">
                  LAB CLAHE, çoklu nesne maskesi ve kümelenmiş konturlar
                </p>
              </div>

              <div className="rounded-2xl border border-white/20 bg-white/10 p-4 text-white backdrop-blur-md">
                <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-200">
                  Ortalama Hız
                </p>
                <p className="mt-1 text-sm font-bold">&lt; 40 ms (Sıfır Bulut API)</p>
                <p className="mt-0.5 text-xs text-white/75">
                  İstek maliyeti olmadan yerel veya konteyner ortamında çalışma
                </p>
              </div>

              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="group rounded-2xl border border-white/20 bg-white/10 p-4 text-white backdrop-blur-md transition hover:bg-white/15"
              >
                <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-200">
                  Açık Kaynak
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-sm font-bold">
                  github.com/emircanm/sera
                  <ExternalLink
                    className="h-3.5 w-3.5 opacity-80 transition group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </p>
                <p className="mt-0.5 text-xs text-white/75">
                  Python FastAPI + Jupyter Notebook + React arayüzü
                </p>
              </a>
            </div>
          </div>
        </section>

        {/* 2. Merkezi Etkileşimli Analiz Stüdyosu (JungleMind Beyaz Kart) */}
        <section id="analiz" className="mx-auto max-w-6xl px-4 py-4 sm:px-6">
          <div className="space-y-6 rounded-3xl border border-[#E5E7EB] bg-white p-5 shadow-xs sm:p-7">
            {/* Üst Kontrol Çubuğu: Mod, Çekirdek ve API Durumu */}
            <div className="flex flex-col gap-4 border-b border-[#E5E7EB] pb-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                {/* Analiz Modu Seçici */}
                <div
                  role="group"
                  aria-label="Analiz Modu"
                  className="inline-flex rounded-xl border border-[#E5E7EB] bg-[#F6F7F4] p-1"
                >
                  {ANALYSIS_MODES.map((item) => {
                    const active = mode === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleManualModeChange(item.value)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "bg-white text-[#155E3D] shadow-xs"
                            : "text-[#525B56] hover:text-[#111815]"
                        }`}
                      >
                        {item.value === "leaf" ? (
                          <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Apple className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                {/* Çekirdek Hassasiyeti */}
                <div
                  role="group"
                  aria-label="Çekirdek Hassasiyeti"
                  className="inline-flex items-center gap-1 rounded-xl border border-[#E5E7EB] bg-[#F6F7F4] p-1"
                >
                  {KERNEL_OPTIONS.map((k) => {
                    const active = kernelSize === k.value;
                    return (
                      <button
                        key={k.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setKernelSize(k.value)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                          active
                            ? "bg-[#111815] text-white"
                            : "text-[#525B56] hover:text-[#111815]"
                        }`}
                      >
                        {k.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Canlı API Durum Rozeti */}
              <div
                aria-live="polite"
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                  apiStatus.online
                    ? "border-emerald-200 bg-emerald-50 text-[#155E3D]"
                    : "border-amber-200 bg-amber-50 text-[#92400E]"
                }`}
              >
                {apiStatus.online ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      Motor Hazır · {apiStatus.cnnLoaded ? "OpenCV + CNN" : "Salt OpenCV"}
                    </span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {apiStatus.checked
                        ? "Python API yerel/sunucu bağlantısı bekleniyor — config.js üzerinden API URL tanımlayın"
                        : "Python API durumu kontrol ediliyor..."}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* 2 Ana Sekme (Fotoğraf Yükle / Canlı Kamera) */}
            <div
              role="tablist"
              aria-label="Giriş yöntemi"
              className="grid w-full grid-cols-2 gap-1 rounded-xl border border-[#E5E7EB] bg-[#F6F7F4] p-1 sm:inline-flex sm:w-auto sm:gap-0"
            >
              <button
                type="button"
                role="tab"
                id="tab-upload"
                aria-selected={activeTab === "upload"}
                onClick={() => {
                  setActiveTab("upload");
                  setErrorMessage("");
                }}
                className={`relative flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-center text-[11px] font-semibold leading-tight transition sm:gap-2 sm:whitespace-nowrap sm:px-4 sm:text-xs ${
                  activeTab === "upload"
                    ? "bg-white text-[#155E3D] shadow-xs after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-[#155E3D]"
                    : "text-[#525B56] hover:text-[#111815]"
                }`}
              >
                <ImageUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Fotoğraf Yükle / Mobil Çekim</span>
              </button>

              <button
                type="button"
                role="tab"
                id="tab-camera"
                aria-selected={activeTab === "camera"}
                onClick={() => {
                  setActiveTab("camera");
                  setErrorMessage("");
                }}
                className={`relative flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-center text-[11px] font-semibold leading-tight transition sm:gap-2 sm:whitespace-nowrap sm:px-4 sm:text-xs ${
                  activeTab === "camera"
                    ? "bg-white text-[#155E3D] shadow-xs after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-[#155E3D]"
                    : "text-[#525B56] hover:text-[#111815]"
                }`}
              >
                <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Canlı Kamera Tarama (HUD)</span>
              </button>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-[#B91C1C]"
              >
                {errorMessage}
              </div>
            )}

            <div role="tabpanel" aria-labelledby="tab-upload" hidden={activeTab !== "upload"}>
              <ImageUploader
                mode={mode}
                kernelSize={kernelSize}
                externalFile={capturedMobileFile}
                onClearExternalFile={() => setCapturedMobileFile(null)}
                onModeChange={setMode}
                onOpenLiveCamera={() => {
                  setActiveTab("camera");
                  setErrorMessage("");
                }}
                onAnalysisComplete={handleAnalysisComplete}
                onError={setErrorMessage}
              />
            </div>

            <div role="tabpanel" aria-labelledby="tab-camera" hidden={activeTab !== "camera"}>
              <CameraScanner
                mode={mode}
                kernelSize={kernelSize}
                onAutoModeChange={handleAutoModeChange}
                onManualModeChange={handleManualModeChange}
                onAnalysisComplete={handleAnalysisComplete}
                onMobilePhotoSelected={(file) => {
                  setCapturedMobileFile(file);
                  setActiveTab("upload");
                }}
                onError={setErrorMessage}
              />
            </div>

            {/* Rapor & 5 Aşamalı İnteraktif İnceleme */}
            <ReportPanel
              report={report}
              onSwitchModeAndRetry={handleSwitchModeAndRetry}
              isRetrying={isRetryingMode}
            />
          </div>
        </section>

        {/* 3. Görüntü İşleme Hattı Bölümü */}
        <PipelineSection />

        {/* 4. Açık Kaynak, Kurulum ve Canlı README */}
        <GithubSetupSection />
      </main>

      {/* Zorunlu Alt Bilgi (Safe-Area destekli) */}
      <footer className="border-t border-[#E5E7EB] bg-white pb-[env(safe-area-inset-bottom)] text-center text-xs text-[#525B56]">
        <div className="mx-auto max-w-6xl px-4 py-6">
          © {currentYear} S.E.R.A. Tüm hakları saklıdır. Powered by{" "}
          <a
            href="https://emirchan.com"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#155E3D] underline-offset-4 transition hover:underline"
          >
            EUSoft&amp;Design
          </a>
        </div>
      </footer>
      </div>
    </div>
  );
}
