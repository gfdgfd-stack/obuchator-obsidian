import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pluginDirectory = path.dirname(fileURLToPath(import.meta.url));
const outputDirectory = path.join(pluginDirectory, "dist", "obuchator");
const releaseFiles = ["main.js", "manifest.json", "styles.css", "versions.json", "README.md"];

fs.rmSync(outputDirectory, { recursive: true, force: true });
fs.mkdirSync(outputDirectory, { recursive: true });

for (const fileName of releaseFiles) {
  const source = path.join(pluginDirectory, fileName);
  if (!fs.existsSync(source)) throw new Error(`Missing plugin release file: ${fileName}`);
  fs.copyFileSync(source, path.join(outputDirectory, fileName));
}

console.log(`Obsidian plugin package: ${outputDirectory}`);
