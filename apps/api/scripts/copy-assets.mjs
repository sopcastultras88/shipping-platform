import { copyFile, mkdir, readdir } from "node:fs/promises";
import path from "node:path";

const src = path.resolve("modules");
const dst = path.resolve("dist", "modules");
await mkdir(dst, { recursive: true });
for (const entry of await readdir(src)) {
  await mkdir(path.join(dst, entry), { recursive: true });
  await copyFile(path.join(src, entry, "module.json"), path.join(dst, entry, "module.json"));
}
console.log(JSON.stringify({ event: "assets.copied", to: dst }));