// Renders PWA icons from public/logo-mark.svg. Usage: node scripts/make-icons.mjs <path-to-@resvg/resvg-js>
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { Resvg } = require(process.argv[2] ?? "@resvg/resvg-js");
const mark = fs.readFileSync(new URL("../public/logo-mark.svg", import.meta.url), "utf8")
  .replace(/<\?xml[^>]*>/, "").replace(/<title[^<]*<\/title>/, "");
const inner = mark.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
const wrap = (bg, scale, radius) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="${radius}" fill="${bg}"/>
  <g transform="translate(${64 - 64 * scale} ${64 - 64 * scale}) scale(${scale})">${inner}</g></svg>`;
const out = (name, svg, size) => {
  const png = new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();
  fs.writeFileSync(new URL(`../public/icons/${name}`, import.meta.url), png);
  console.log(name, png.length);
};
out("icon-192.png", wrap("#F4F7F6", 0.86, 28), 192);
out("icon-512.png", wrap("#F4F7F6", 0.86, 28), 512);
out("icon-maskable-512.png", wrap("#F4F7F6", 0.66, 0), 512);
out("logo-1024.png", wrap("none", 1, 0), 1024);
