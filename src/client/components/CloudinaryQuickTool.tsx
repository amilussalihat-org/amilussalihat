import { useState, type ChangeEvent } from "react";
import { CloudUpload, ExternalLink, Loader2 } from "lucide-react";
import { useApp } from "../context/AppContext";

const CLOUDINARY_CLOUD_STORAGE_KEY = "amilus_cloudinary_cloud_name_v1";
const CLOUDINARY_PRESET_STORAGE_KEY = "amilus_cloudinary_upload_preset_v1";

function loadStoredValue(key: string): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function saveStoredValue(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors
  }
}

interface CloudinaryQuickToolProps {
  onUploadedUrl: (url: string) => void;
  compact?: boolean;
}

export function CloudinaryQuickTool({
  onUploadedUrl,
  compact = false,
}: CloudinaryQuickToolProps) {
  const { t } = useApp();
  const [uploadPanelOpen, setUploadPanelOpen] = useState(false);
  const [cloudName, setCloudName] = useState(() => loadStoredValue(CLOUDINARY_CLOUD_STORAGE_KEY));
  const [uploadPreset, setUploadPreset] = useState(() =>
    loadStoredValue(CLOUDINARY_PRESET_STORAGE_KEY)
  );
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const cleanCloud = cloudName.trim();
    const cleanPreset = uploadPreset.trim();
    if (!cleanCloud || !cleanPreset) {
      setUploadError(
        t(
          "সরাসরি আপলোড করতে আপনার Cloudinary Cloud Name এবং Unsigned Upload Preset দিন।",
          "Enter your Cloudinary Cloud Name and Unsigned Upload Preset first."
        )
      );
      return;
    }

    saveStoredValue(CLOUDINARY_CLOUD_STORAGE_KEY, cleanCloud);
    saveStoredValue(CLOUDINARY_PRESET_STORAGE_KEY, cleanPreset);

    setUploading(true);
    setUploadError(null);
    setUploadSuccess(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("upload_preset", cleanPreset);

      const res = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cleanCloud)}/image/upload`,
        {
          method: "POST",
          body: formData,
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        secure_url?: string;
        url?: string;
        error?: { message?: string };
      };
      const uploaded = data.secure_url || data.url;
      if (!res.ok || !uploaded) {
        throw new Error(
          data.error?.message ||
            t("Cloudinary আপলোড ব্যর্থ হয়েছে। সেটিংস যাচাই করুন।", "Cloudinary upload failed.")
        );
      }

      onUploadedUrl(uploaded);
      setUploadSuccess(t("Cloudinary থেকে ছবির লিঙ্ক যুক্ত হয়েছে!", "Cloudinary image URL inserted!"));
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : t("Cloudinary আপলোডে সমস্যা হয়েছে।", "Cloudinary upload error.")
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <a
          href="https://cloudinary.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-lg border border-sky-600/30 bg-sky-500/10 px-2.5 py-1 font-semibold text-sky-800 hover:bg-sky-500/20 dark:border-sky-400/30 dark:bg-sky-950/40 dark:text-sky-200"
        >
          <ExternalLink className="h-3 w-3 shrink-0" />
          <span className="font-bengali">
            {t("Cloudinary.com খুলুন", "Open Cloudinary.com")}
          </span>
        </a>

        <button
          type="button"
          onClick={() => setUploadPanelOpen((v) => !v)}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-canvas)] px-2.5 py-1 font-semibold text-emerald-800 hover:border-emerald-600/40 dark:text-[#E0CEBA] cursor-pointer"
        >
          <CloudUpload className="h-3 w-3 shrink-0" />
          <span className="font-bengali">
            {uploadPanelOpen
              ? t("ডিরেক্ট আপলোডার বন্ধ", "Hide Direct Upload")
              : t("সরাসরি Cloudinary আপলোড", "Direct Cloudinary Upload")}
          </span>
        </button>

        {!compact && (
          <span className="font-bengali text-[var(--text-secondary)]">
            {t(
              "Cloudinary-তে ছবি আপলোড করে পাওয়া লিঙ্ক নিচের বক্সে পেস্ট করুন",
              "Upload on Cloudinary & paste the HTTPS link below"
            )}
          </span>
        )}
      </div>

      {uploadPanelOpen && (
        <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-canvas)]/80 p-3 space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="font-bengali mb-0.5 block text-[10px] font-semibold text-[var(--text-secondary)]">
                {t("Cloudinary Cloud Name", "Cloudinary Cloud Name")}
              </label>
              <input
                type="text"
                value={cloudName}
                onChange={(e) => {
                  setCloudName(e.target.value);
                  saveStoredValue(CLOUDINARY_CLOUD_STORAGE_KEY, e.target.value);
                }}
                placeholder="e.g. amilussalihat"
                className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="font-bengali mb-0.5 block text-[10px] font-semibold text-[var(--text-secondary)]">
                {t("Unsigned Upload Preset", "Unsigned Upload Preset")}
              </label>
              <input
                type="text"
                value={uploadPreset}
                onChange={(e) => {
                  setUploadPreset(e.target.value);
                  saveStoredValue(CLOUDINARY_PRESET_STORAGE_KEY, e.target.value);
                }}
                placeholder="e.g. amilus_unsigned"
                className="w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="btn-logo inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs cursor-pointer">
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CloudUpload className="h-3.5 w-3.5" />
              )}
              <span className="font-bengali">
                {uploading
                  ? t("আপলোড হচ্ছে...", "Uploading...")
                  : t("ছবি বাছাই করে Cloudinary-তে আপলোড", "Choose Photo & Upload")}
              </span>
              <input
                type="file"
                accept="image/*"
                disabled={uploading}
                onChange={(e) => void handleFileUpload(e)}
                className="sr-only"
              />
            </label>
            {uploadSuccess && (
              <span className="font-bengali text-[11px] font-semibold text-emerald-700 dark:text-[#E0CEBA]">
                ✓ {uploadSuccess}
              </span>
            )}
            {uploadError && (
              <span className="font-bengali text-[11px] font-semibold text-rose-600 dark:text-amber-300">
                ⚠ {uploadError}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
