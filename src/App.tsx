import { useEffect } from "react";
import { launchedAsApp, rememberedBed, useOnline, usePrefs, useRoute } from "./lib/device";
import { ensureUser, refreshSettings } from "./lib/firebase";
import { normaliseCode } from "./lib/store";
import { Bedside } from "./screens/Bedside";
import { FamilyView } from "./screens/FamilyView";
import { Home } from "./screens/Home";
import { PrintCard } from "./screens/PrintCard";
import { Setup } from "./screens/Setup";
import { Station } from "./screens/Station";

// The home-screen icon opens "/". On a tablet that belongs to a bed, that means the patient's board.
if (!location.hash.replace(/^#\/?/, "") && launchedAsApp()) {
  const bed = rememberedBed();
  if (bed) history.replaceState(null, "", `#/bed/${bed.code}`);
}

export function App() {
  const [section, param] = useRoute();
  const online = useOnline();
  usePrefs(); // applies text size / theme to <html> on every screen

  useEffect(() => {
    void ensureUser().catch((e) => console.warn("[HBT] sign-in failed", e));
    void refreshSettings();
    const id = window.setInterval(() => void refreshSettings(), 10 * 60_000);
    return () => window.clearInterval(id);
  }, []);

  const code = param ? normaliseCode(param) : undefined;

  return (
    <>
      {/* The bedside shows its own, fuller notice with the number of messages waiting. */}
      {!online && section !== "bed" && (
        <div className="offline-bar" role="status">
          Offline. Messages are saved on this device and will send when the connection returns.
        </div>
      )}
      {section === "setup" ? (
        <Setup />
      ) : section === "bed" && code ? (
        <Bedside code={code} />
      ) : section === "station" ? (
        <Station add={code} />
      ) : section === "card" && code ? (
        <PrintCard code={code} />
      ) : section === "family" && code ? (
        <FamilyView code={code} />
      ) : (
        <Home />
      )}
    </>
  );
}
