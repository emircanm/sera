const STORAGE_KEY = "sera_api_url";

function isPrivateLanHost(hostname) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    /^192\.168\.\d+\.\d+$/.test(hostname) ||
    /^10\.\d+\.\d+\.\d+$/.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(hostname)
  );
}

function isTunnelHost(hostname) {
  return (
    hostname.endsWith(".trycloudflare.com") ||
    hostname.endsWith(".lhr.life") ||
    hostname.endsWith(".ngrok-free.app")
  );
}

function resolveApiConfig() {
  let savedApi = "";
  if (typeof window !== "undefined") {
    try {
      const params = new URLSearchParams(window.location.search);
      const apiParam = params.get("api");
      if (apiParam) {
        if (apiParam.toLowerCase() === "reset") {
          window.localStorage.removeItem(STORAGE_KEY);
        } else if (/^https?:\/\//i.test(apiParam)) {
          window.localStorage.setItem(STORAGE_KEY, apiParam.replace(/\/+$/, ""));
        }
      }
      savedApi = (window.localStorage.getItem(STORAGE_KEY) || "").replace(/\/+$/, "");
    } catch {
      // localStorage erişilemezse varsayılana düş
    }
  }

  if (savedApi) {
    return { baseUrl: savedApi, allowStaticFallback: false };
  }

  if (import.meta.env.VITE_API_URL) {
    return {
      baseUrl: import.meta.env.VITE_API_URL.replace(/\/+$/, ""),
      allowStaticFallback: false,
    };
  }

  if (typeof window !== "undefined") {
    const { origin, hostname, port } = window.location;
    if (isTunnelHost(hostname)) {
      return { baseUrl: origin, allowStaticFallback: false };
    }
    if (isPrivateLanHost(hostname)) {
      const baseUrl = port === "5173" ? `http://${hostname}:8000` : origin;
      return { baseUrl, allowStaticFallback: false };
    }
    return { baseUrl: `http://${hostname}:8000`, allowStaticFallback: true };
  }

  return { baseUrl: "http://127.0.0.1:8000", allowStaticFallback: false };
}

const API_CONFIG = resolveApiConfig();

export const API_BASE_URL = API_CONFIG.baseUrl;
export const ALLOW_STATIC_DEMO_FALLBACK = API_CONFIG.allowStaticFallback;

export const GITHUB_REPO_URL = "https://github.com/emircanm/sera";
export const GITHUB_RAW_README_URL =
  "https://raw.githubusercontent.com/emircanm/sera/main/README.md";

export const ANALYSIS_MODES = [
  {
    value: "leaf",
    label: "Yaprak Hastalık Modu",
    short: "Yaprak",
    description: "LAB ve HSV ile nekroz, kloroz ve kuru mantar lekeleri",
  },
  {
    value: "fruit",
    label: "Meyve Yüzey Modu",
    short: "Meyve",
    description: "Kırmızı ve sarı kabuğu korumalı adaptif LAB leke analizi",
  },
];

export const KERNEL_OPTIONS = [
  { value: 3, label: "3×3 İnce", detail: "Küçük kurt deliği ve erken nokta lekeleri" },
  { value: 5, label: "5×5 Dengeli", detail: "Gürültü temizliği ve leke detayı dengesi" },
  { value: 7, label: "7×7 Geniş", detail: "Yalnızca büyük çürük ve yanıklık odakları" },
];
