import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pluginDirectory = path.dirname(fileURLToPath(import.meta.url));
const vaultArgument = process.argv[2];

if (!vaultArgument) {
  throw new Error('Укажите путь к vault: npm run plugin:install -- "C:\\Notes\\My vault"');
}

const vaultPath = fs.realpathSync(vaultArgument);
const obsidianDirectory = path.join(vaultPath, ".obsidian");
if (
  !fs.statSync(vaultPath).isDirectory() ||
  !fs.existsSync(obsidianDirectory) ||
  !fs.statSync(obsidianDirectory).isDirectory()
) {
  throw new Error("В указанной папке не найден Obsidian vault.");
}

const packageDirectory = path.join(pluginDirectory, "dist", "obuchator");
const targetDirectory = path.join(obsidianDirectory, "plugins", "obuchator");
fs.mkdirSync(targetDirectory, { recursive: true });

for (const fileName of ["main.js", "manifest.json", "styles.css", "versions.json", "README.md"]) {
  fs.copyFileSync(path.join(packageDirectory, fileName), path.join(targetDirectory, fileName));
}

console.log(`Obuchator installed to: ${targetDirectory}`);
console.log("Reload Obsidian and enable Obuchator in Community plugins.");
