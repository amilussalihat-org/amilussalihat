import QRCode from "qrcode";

export interface BanglaQrPayloadParams {
  amount: number;
  fundSlug: string;
  merchantId?: string;
}

function formatTlv(tag: string, value: string): string {
  const len = String(value.length).padStart(2, "0");
  return `${tag}${len}${value}`;
}

/**
 * Standard EMVCo CRC-16/CCITT-FALSE checksum (poly 0x1021, init 0xFFFF).
 */
export function computeEmvCrc16(payloadWithoutCrcValue: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payloadWithoutCrcValue.length; i++) {
    crc ^= payloadWithoutCrcValue.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function sanitizeAsciiField(raw: string, maxLen: number): string {
  return raw
    .replace(/[^A-Za-z0-9 ._-]/g, "")
    .trim()
    .slice(0, maxLen);
}

/**
 * Generates an EMVCo Merchant-Presented Mode (MPM) Bangla QR payload string
 * with ISO 4217 BDT currency code (050), MCC 8398 (charitable organizations),
 * and dynamic donation amount.
 */
export function buildBanglaQrPayload({
  amount,
  fundSlug,
  merchantId = "AMILUSSALIHAT.ORG",
}: BanglaQrPayloadParams): string {
  const cleanAmount = Math.max(0, Math.round(amount));
  const cleanFundRef = sanitizeAsciiField(fundSlug || "general", 20) || "general";
  const cleanMerchantId = sanitizeAsciiField(merchantId, 32) || "AMILUSSALIHAT.ORG";

  const merchantAccountInfo = [
    formatTlv("00", "bd.org.banglaqr"),
    formatTlv("01", cleanMerchantId),
    formatTlv("02", cleanFundRef),
  ].join("");

  const additionalData = [
    formatTlv("05", cleanFundRef),
    formatTlv("08", "Donation"),
  ].join("");

  const body = [
    formatTlv("00", "01"),
    formatTlv("01", cleanAmount > 0 ? "12" : "11"),
    formatTlv("26", merchantAccountInfo),
    formatTlv("52", "8398"),
    formatTlv("53", "050"),
    ...(cleanAmount > 0 ? [formatTlv("54", String(cleanAmount))] : []),
    formatTlv("58", "BD"),
    formatTlv("59", "AMILUS SALIHAT"),
    formatTlv("60", "DHAKA"),
    formatTlv("62", additionalData),
    "6304",
  ].join("");

  return `${body}${computeEmvCrc16(body)}`;
}

export async function renderBanglaQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: 320,
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#123526",
      light: "#FFFFFF",
    },
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Generates a framed high-resolution PNG card of the Bangla QR payment slip
 * so mobile users can save to their gallery and scan from MFS/Banking apps.
 */
export async function buildBanglaQrDownloadPngDataUrl(options: {
  payload: string;
  amountLabel: string;
  fundTitle: string;
}): Promise<string> {
  const width = 720;
  const height = 920;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return renderBanglaQrDataUrl(options.payload);
  }

  // Warm cream background matching Amilus Salihat palette
  ctx.fillStyle = "#FAF8F1";
  ctx.fillRect(0, 0, width, height);

  // Outer card surface
  drawRoundedRect(ctx, 32, 32, width - 64, height - 64, 32);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#D9CEB8";
  ctx.stroke();

  // Official dark green top banner
  ctx.save();
  drawRoundedRect(ctx, 32, 32, width - 64, 152, 32);
  ctx.clip();
  ctx.fillStyle = "#1B4332";
  ctx.fillRect(32, 32, width - 64, 152);
  ctx.fillStyle = "#F42A41";
  ctx.fillRect(32, 174, width - 64, 10);
  ctx.restore();

  // Banner title
  ctx.fillStyle = "#FAF8F1";
  ctx.textAlign = "center";
  ctx.font = "bold 36px system-ui, -apple-system, sans-serif";
  ctx.fillText("BANGLA QR  •  বাংলা QR", width / 2, 98);
  ctx.fillStyle = "#E8DFC8";
  ctx.font = "600 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("আমিলুস সালিহাত | Amilus Salihat", width / 2, 142);

  // Amount & fund summary
  ctx.fillStyle = "#1B4332";
  ctx.font = "bold 34px system-ui, -apple-system, sans-serif";
  ctx.fillText(`পেমেন্টের পরিমাণ: ${options.amountLabel}`, width / 2, 246);

  ctx.fillStyle = "#4C5A54";
  ctx.font = "600 20px system-ui, -apple-system, sans-serif";
  const fundTruncated =
    options.fundTitle.length > 46 ? `${options.fundTitle.slice(0, 43)}...` : options.fundTitle;
  ctx.fillText(fundTruncated, width / 2, 286);

  // High-contrast QR matrix centered
  const qrCanvas = document.createElement("canvas");
  await QRCode.toCanvas(qrCanvas, options.payload, {
    width: 440,
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#123526",
      light: "#FFFFFF",
    },
  });

  drawRoundedRect(ctx, 124, 316, 472, 472, 24);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#E4DBC7";
  ctx.stroke();

  ctx.drawImage(qrCanvas, 140, 332, 440, 440);

  // Supported apps footer
  ctx.fillStyle = "#1B4332";
  ctx.font = "600 20px system-ui, -apple-system, sans-serif";
  ctx.fillText("bKash • Nagad • Rocket • Upay • NexusPay • CellFin • All Banks", width / 2, 836);

  ctx.fillStyle = "#6B7280";
  ctx.font = "500 17px system-ui, -apple-system, sans-serif";
  ctx.fillText("যেকোনো ব্যাংক বা মোবাইল ব্যাংকিং অ্যাপ থেকে Scan QR করুন", width / 2, 868);

  return canvas.toDataURL("image/png");
}
