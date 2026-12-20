import { lazy, Suspense, useState } from "react";
import { BookOpen, Check, Copy, ExternalLink, Terminal } from "lucide-react";
import { GITHUB_RAW_README_URL, GITHUB_REPO_URL } from "../config";

const MarkdownViewer = lazy(() => import("./MarkdownViewer"));

const INSTALL_SNIPPETS = {
  unix: `git clone https://github.com/emircanm/sera.git
cd sera
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn backend.main:app --host 127.0.0.1 --port 8000`,
  windows: `git clone https://github.com/emircanm/sera.git
cd sera
py -3.12 -m venv .venv
.venv\\Scripts\\Activate.ps1
pip install -r requirements.txt
uvicorn backend.main:app --host 127.0.0.1 --port 8000`,
};

const FALLBACK_README = `# S.E.R.A. — Segmentasyon ve Erken Risk Analizi

GitHub deposundaki canlı \`README.md\` henüz yayınlanmadı veya erişilemedi; yerel teknik özet gösteriliyor.

## Hızlı Başlangıç
- **1. Aşama (OpenCV):** \`python test_local.py --demo\` (Yaprak ve meyve modları için 5 aşamalı PNG raporu)
- **2. Aşama (Keras CNN):** \`python training/train_model.py\` (\`<5 MB\` hafif CNN + \`model_meta.json\`)
- **3. Aşama (FastAPI):** \`uvicorn backend.main:app --port 8000\` (\`/health\`, \`/analyze\`, \`/analyze-multi\`, \`/analyze-frame\`)

Depo adresi: https://github.com/emircanm/sera`;

export default function GithubSetupSection() {
  const [osTab, setOsTab] = useState("unix");
  const [copied, setCopied] = useState(false);
  const [readmeOpen, setReadmeOpen] = useState(false);
  const [readmeLoading, setReadmeLoading] = useState(false);
  const [readmeText, setReadmeText] = useState("");
  const [readmeSource, setReadmeSource] = useState("idle");

  const activeSnippet = INSTALL_SNIPPETS[osTab];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeSnippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleToggleReadme = async () => {
    if (readmeOpen) {
      setReadmeOpen(false);
      return;
    }
    setReadmeOpen(true);
    if (readmeSource !== "idle") return;

    setReadmeLoading(true);
    try {
      const res = await fetch(GITHUB_RAW_README_URL, { cache: "no-store" });
      if (!res.ok) throw new Error("README alınamadı");
      const text = await res.text();
      if (!text.trim()) throw new Error("Boş README");
      setReadmeText(text);
      setReadmeSource("github");
    } catch {
      setReadmeText(FALLBACK_README);
      setReadmeSource("fallback");
    } finally {
      setReadmeLoading(false);
    }
  };

  return (
    <section id="kurulum" className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6">
      <div className="rounded-3xl border border-[#E5E7EB] bg-white p-6 shadow-xs sm:p-8">
        <div className="grid gap-8 lg:grid-cols-[1fr_1.15fr] lg:items-start">
          <div className="space-y-4">
            <p className="text-xs font-bold uppercase tracking-widest text-[#155E3D]">
              Açık Kaynak ve Yerel Kurulum
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-[#111815]">
              Kendi bilgisayarınızda dakikalar içinde çalıştırın
            </h2>
            <p className="text-sm leading-relaxed text-[#525B56]">
              Tüm OpenCV motoru, hafif Keras CNN eğitim betiği, Jupyter Notebook sunumu ve FastAPI backend kodları açık kaynak olarak GitHub üzerinde paylaşılmaktadır.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-[#111815] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#155E3D]"
              >
                GitHub Deposu (emircanm/sera)
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>

              <button
                type="button"
                onClick={handleToggleReadme}
                className="inline-flex items-center gap-2 rounded-xl border border-[#D6DCD8] bg-[#F6F7F4] px-4 py-2.5 text-xs font-semibold text-[#111815] transition hover:border-[#155E3D] hover:text-[#155E3D]"
              >
                <BookOpen className="h-3.5 w-3.5 text-[#155E3D]" aria-hidden="true" />
                {readmeOpen ? "README.md Önizlemesini Gizle" : "GitHub README.md'yi Görüntüle"}
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#1E2924] bg-[#111815]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Terminal className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                <div role="tablist" aria-label="İşletim sistemi seçimi" className="inline-flex rounded-lg bg-white/8 p-0.5">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={osTab === "unix"}
                    onClick={() => setOsTab("unix")}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      osTab === "unix" ? "bg-[#155E3D] text-white" : "text-slate-300 hover:text-white"
                    }`}
                  >
                    macOS / Linux
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={osTab === "windows"}
                    onClick={() => setOsTab("windows")}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      osTab === "windows" ? "bg-[#155E3D] text-white" : "text-slate-300 hover:text-white"
                    }`}
                  >
                    Windows (PowerShell)
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/20"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                    Kopyalandı
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    Kopyala
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto p-4 text-xs leading-6 text-slate-200">
              <code>{activeSnippet}</code>
            </pre>
          </div>
        </div>

        {readmeOpen && (
          <div className="mt-6 rounded-2xl border border-[#E5E7EB] bg-[#F6F7F4]/70 p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-2.5">
              <span className="text-xs font-bold text-[#111815]">
                README.md ({readmeSource === "github" ? "GitHub Canlı İçerik" : "Yerel Özet"})
              </span>
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-[#155E3D] hover:underline"
              >
                GitHub&apos;da Aç
              </a>
            </div>
            {readmeLoading ? (
              <p className="text-xs text-[#525B56]">README.md yükleniyor...</p>
            ) : (
              <Suspense fallback={<p className="text-xs text-[#525B56]">Markdown hazırlanıyor...</p>}>
                <MarkdownViewer content={readmeText} />
              </Suspense>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
