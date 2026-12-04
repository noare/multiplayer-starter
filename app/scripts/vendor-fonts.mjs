// Downloads the three faces named in Q from Google Fonts into public/fonts, so the
// site never needs the network for type. After changing Q: npm run fonts
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const Q = "family=Geist+Mono:wght@400;500&family=Karla:ital,wght@0,400;0,500;0,700;1,400&family=League+Spartan:wght@600;700";
await mkdir("public/fonts", { recursive: true });
const css = await (await fetch(`https://fonts.googleapis.com/css2?${Q}&display=swap`, { headers: { "User-Agent": UA } })).text();
let out = "";
for (const block of css.split(/(?=\/\* [a-z-]+ \*\/)/).filter((b) => /^\/\* latin(-ext)? \*\//.test(b))) {
  const url = block.match(/url\((https:[^)]+\.woff2)\)/)?.[1];
  if (!url) continue;
  const name = createHash("sha1").update(url).digest("hex").slice(0, 16) + ".woff2";
  await writeFile(`public/fonts/${name}`, Buffer.from(await (await fetch(url)).arrayBuffer()));
  out += block.replace(url, `/fonts/${name}`);
}
await writeFile("public/fonts/fonts.css", out);
console.log(out.match(/@font-face/g)?.length, "faces");
