import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ALLOW_STATIC_DEMO_FALLBACK, API_BASE_URL } from "../config";

const GITHUB_RAW_BASE = "https://raw.githubusercontent.com/emircanm/sera/main";

function resolveReadmeImageSrc(src) {
  if (!src) return src;
  if (/^(https?:|data:|blob:)/i.test(src)) return src;
  const cleaned = src.replace(/^\.?\//, "");
  if (cleaned.startsWith("docs/images/")) {
    return ALLOW_STATIC_DEMO_FALLBACK
      ? `${GITHUB_RAW_BASE}/${cleaned}`
      : `${API_BASE_URL}/${cleaned}`;
  }
  return src;
}

export default function MarkdownViewer({ content }) {
  return (
    <div className="sera-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          img: ({ src, alt, ...props }) => (
            <img
              {...props}
              src={resolveReadmeImageSrc(src)}
              alt={alt || ""}
              loading="lazy"
              className="my-2 h-auto max-w-full rounded-xl border border-[#E5E7EB]"
            />
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
