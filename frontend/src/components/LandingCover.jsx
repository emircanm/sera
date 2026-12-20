import { useEffect, useRef, useState } from "react";
import { ArrowRight, ExternalLink } from "lucide-react";
import { GITHUB_REPO_URL } from "../config";

const HERO_SOURCES = ["./hero-botanical.webp", "./hero-botanical.jpg"];

export default function LandingCover({ isActive, onEnterStudio, currentYear }) {
  const [sourceIndex, setSourceIndex] = useState(0);
  const [imageLoaded, setImageLoaded] = useState(false);
  const touchStartRef = useRef(null);
  const wheelLockRef = useRef(false);

  const hasImageCandidate = sourceIndex < HERO_SOURCES.length;

  // Masaüstü: ArrowRight klavye ve belirgin yatay trackpad/wheel kaydırması
  useEffect(() => {
    if (!isActive) return;

    const handleKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        onEnterStudio();
      }
    };

    const handleWheel = (e) => {
      if (wheelLockRef.current) return;
      if (e.deltaX > 38 && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.4) {
        wheelLockRef.current = true;
        onEnterStudio();
        window.setTimeout(() => {
          wheelLockRef.current = false;
        }, 700);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("wheel", handleWheel, { passive: true });
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("wheel", handleWheel);
    };
  }, [isActive, onEnterStudio]);

  const handleTouchStart = (e) => {
    const touch = e.touches?.[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = e.changedTouches?.[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    // Sağdan sola yatay kaydırma -> sağdaki Stüdyo ekranını açar
    if (dx < -48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      onEnterStudio();
    }
  };

  return (
    <section
      aria-label="S.E.R.A. Giriş Ekranı"
      aria-hidden={!isActive}
      inert={!isActive ? "" : undefined}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={`sera-panel-transition fixed inset-0 z-40 flex min-h-[100dvh] w-full flex-col justify-between overflow-hidden bg-[#0a1f16] text-white ${
        isActive ? "translate-x-0 opacity-100" : "-translate-x-full pointer-events-none"
      }`}
    >
      {/* Arka Plan Katmanı: Koyu Orman Gradyanı ve Botanik SVG Silüeti (alt ucu #0a1f16) */}
      <div
        aria-hidden="true"
        className="sera-landing-fallback pointer-events-none fixed inset-0 -z-10"
      >
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full opacity-25"
        >
          <defs>
            <linearGradient id="leafShadeA" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#34D399" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#064E3B" stopOpacity="0.05" />
            </linearGradient>
            <linearGradient id="leafShadeB" x1="100%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#6EE7B7" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#0F766E" stopOpacity="0.04" />
            </linearGradient>
          </defs>
          <path
            d="M1120 -40 C1340 120, 1420 380, 1210 640 C1020 510, 960 220, 1120 -40 Z"
            fill="url(#leafShadeA)"
          />
          <path
            d="M1140 10 C1190 230, 1210 430, 1210 640"
            stroke="#A7F3D0"
            strokeOpacity="0.3"
            strokeWidth="2"
            fill="none"
          />
          <path
            d="M840 940 C780 650, 930 430, 1260 360 C1230 620, 1080 820, 840 940 Z"
            fill="url(#leafShadeB)"
          />
          <path
            d="M180 940 C80 710, 140 500, 390 420 C360 660, 290 810, 180 940 Z"
            fill="url(#leafShadeB)"
          />
          <path
            d="M0 720 Q460 540 920 680 T1440 520"
            fill="none"
            stroke="#A7F3D0"
            strokeOpacity="0.2"
            strokeWidth="1.5"
          />
        </svg>
      </div>

      {/* Opsiyonel Gerçek Botanik Arka Plan Görseli (public/hero-botanical.webp veya .jpg) */}
      {hasImageCandidate && (
        <img
          src={HERO_SOURCES[sourceIndex]}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          decoding="async"
          onLoad={() => setImageLoaded(true)}
          onError={() => {
            setImageLoaded(false);
            setSourceIndex((idx) => idx + 1);
          }}
          className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
            imageLoaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}

      {/* Okunabilirlik Maskesi */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B1F16]/85 via-[#0B1F16]/50 to-[#0B1F16]/25"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a1f16] via-transparent to-[#07150F]/35"
      />

      {/* Üst Bar (Safe-Area destekli) */}
      <header className="relative z-10 w-full pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 pt-5 sm:px-8 sm:pt-7">
        <div className="flex items-center gap-3">
          <svg
            viewBox="0 0 36 36"
            className="h-9 w-9 shrink-0"
            role="img"
            aria-label="S.E.R.A. logosu"
          >
            <rect width="36" height="36" rx="10" fill="#F6F7F4" fillOpacity="0.14" stroke="#A7F3D0" strokeOpacity="0.45" />
            <path d="M26 10C17 10 10 17 10 26c9 0 16-7 16-16Z" fill="#F6F7F4" />
            <path
              d="M10 26 21 15"
              stroke="#155E3D"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
          <div className="leading-tight">
            <span className="block text-sm font-bold tracking-tight text-white">S.E.R.A.</span>
            <span className="block text-[10px] font-medium tracking-wider text-emerald-200/85">
              EUSoft&amp;Design
            </span>
          </div>
        </div>

        <a
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-md transition hover:border-emerald-300/60 hover:bg-white/20"
        >
          <span>GitHub (emircanm/sera)</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
        </div>
      </header>

      {/* Sol / Orta Editorial Odak Alanı */}
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 py-6 sm:px-8">
        <div className="max-w-2xl space-y-5 pr-0 md:pr-24">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200/30 bg-white/10 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-emerald-100 backdrop-blur-md">
            Segmentasyon ve Erken Risk Analizi • OpenCV + CNN
          </span>

          <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl lg:leading-[1.08]">
            Bitki sağlığını piksel düzeyinde okuyun.
          </h1>

          <p className="max-w-xl text-sm leading-relaxed text-emerald-50/85 sm:text-base">
            Dış bulut API&apos;lerine bağlı kalmadan, milisaniyeler içinde açıklanabilir yaprak ve meyve hasar analizi.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onEnterStudio}
              className="group inline-flex items-center gap-2.5 rounded-2xl bg-[#F6F7F4] px-5 py-3 text-sm font-bold text-[#111815] shadow-lg transition hover:bg-white"
            >
              <span>Analiz Stüdyosuna Geç</span>
              <ArrowRight
                className="h-4 w-4 text-[#155E3D] transition-transform duration-300 group-hover:translate-x-1"
                aria-hidden="true"
              />
            </button>
            <span className="hidden text-xs font-medium text-emerald-100/70 sm:inline">
              veya sağ ok tuşu (→) / yatay kaydırma
            </span>
          </div>
        </div>

        {/* Alt TERRA Tarzı 3 Sade Cam Telemetri Kutusu */}
        <div className="mt-8 grid max-w-3xl grid-cols-1 gap-3 sm:mt-10 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/18 bg-white/10 px-4 py-3.5 backdrop-blur-md">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-emerald-200/90">
              İşlem Hattı
            </p>
            <p className="mt-1 text-sm font-bold text-white">5 Aşamalı OpenCV</p>
          </div>
          <div className="rounded-2xl border border-white/18 bg-white/10 px-4 py-3.5 backdrop-blur-md">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-emerald-200/90">
              Performans
            </p>
            <p className="mt-1 text-sm font-bold text-white">&lt; 40 ms Yerel Motor</p>
          </div>
          <div className="rounded-2xl border border-white/18 bg-white/10 px-4 py-3.5 backdrop-blur-md">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-emerald-200/90">
              Mimari
            </p>
            <p className="mt-1 text-sm font-bold text-white">Açık Kaynak</p>
          </div>
        </div>
      </div>

      {/* Sağ Kenar "Analize Geç →" İnteraktif Ok Tetikleyicisi (Mobilde gizli) */}
      <button
        type="button"
        onClick={onEnterStudio}
        aria-label="Analize Geç"
        className="group fixed right-7 top-1/2 z-20 hidden -translate-y-1/2 flex-col items-center gap-2.5 rounded-3xl border border-white/30 bg-white/15 px-3.5 py-5 text-xs font-bold text-white shadow-xl backdrop-blur-md transition hover:border-emerald-300/70 hover:bg-[#155E3D] md:flex"
      >
        <span className="tracking-wide md:[writing-mode:vertical-rl] md:rotate-180">
          Analize Geç
        </span>
        <span className="sera-arrow-nudge flex h-9 w-9 items-center justify-center rounded-full bg-[#F6F7F4] text-[#155E3D] shadow-sm transition group-hover:bg-white">
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </button>

      {/* Alt Bilgi Satırı (Arka planla bütünleşik, ayrı şerit yok) */}
      <footer className="relative z-10 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2 text-center text-[11px] text-emerald-100/75">
        <div className="mx-auto max-w-6xl px-4">
          © {currentYear} S.E.R.A. Tüm hakları saklıdır. Powered by{" "}
          <a
            href="https://emirchan.com"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-emerald-200 underline-offset-4 transition hover:text-white hover:underline"
          >
            EUSoft&amp;Design
          </a>
        </div>
      </footer>
    </section>
  );
}
