// Copies the MediaPipe vision WebAssembly runtime into public/ so the blink switch is
// served from our own Firebase Hosting origin (no third-party CDN, works with the PWA).
import { copyFileSync, mkdirSync } from "node:fs";
const from = "node_modules/@mediapipe/tasks-vision/wasm";
const to = "public/mediapipe/wasm";
mkdirSync(to, { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) copyFileSync(`${from}/${f}`, `${to}/${f}`);
