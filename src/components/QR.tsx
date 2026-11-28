import { useEffect, useState } from "react";

/** A QR code for a link, drawn on this device (no web service sees the link). */
export function QR({ value, size = 168, label }: { value: string; size?: number; label: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    import("qrcode")
      .then((q) => q.toDataURL(value, { margin: 1, width: size * 2, color: { dark: "#16233f", light: "#ffffff" }, errorCorrectionLevel: "M" }))
      .then((url) => live && setSrc(url))
      .catch(() => live && setSrc(null));
    return () => {
      live = false;
    };
  }, [value, size]);
  return src ? (
    <img className="qr" src={src} width={size} height={size} alt={label} />
  ) : (
    <span className="qr qr-empty" style={{ width: size, height: size }} aria-hidden="true" />
  );
}

/** Links that open this app at a given screen, wherever it is hosted. */
export function appLink(path: string): string {
  return `${location.origin}${location.pathname}#${path}`;
}
