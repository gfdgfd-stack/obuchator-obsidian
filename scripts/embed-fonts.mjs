import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectDirectory = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const stylesPath = path.join(projectDirectory, "styles.css");
const licensePath = path.join(projectDirectory, "licenses", "GEIST-OFL-1.1.txt");
const markerStart = "/* obuchator-fonts:start */";
const markerEnd = "/* obuchator-fonts:end */";
const faces = [
  {
    family: "Obuchator Geist",
    file: "node_modules/@fontsource-variable/geist/files/geist-cyrillic-wght-normal.woff2",
    unicodeRange: "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116",
  },
  {
    family: "Obuchator Geist",
    file: "node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
    unicodeRange: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
  },
  {
    family: "Obuchator Geist Mono",
    file: "node_modules/@fontsource-variable/geist-mono/files/geist-mono-cyrillic-wght-normal.woff2",
    unicodeRange: "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116",
  },
  {
    family: "Obuchator Geist Mono",
    file: "node_modules/@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2",
    unicodeRange: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD",
  },
];

const declarations = await Promise.all(faces.map(async ({ family, file, unicodeRange }) => {
  const bytes = await readFile(path.join(projectDirectory, file));
  return `@font-face {\n  font-family: "${family}";\n  font-style: normal;\n  font-display: swap;\n  font-weight: 100 900;\n  src: url("data:font/woff2;base64,${bytes.toString("base64")}") format("woff2-variations");\n  unicode-range: ${unicodeRange};\n}`;
}));

const source = await readFile(stylesPath, "utf8");
const license = await readFile(licensePath, "utf8");
const block = `${markerStart}\n/* Geist by Vercel; binaries supplied by Fontsource.\n\n${license.trim()}\n*/\n${declarations.join("\n\n")}\n${markerEnd}`;
const pattern = new RegExp(`${markerStart.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?${markerEnd.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
if (!pattern.test(source)) throw new Error("Font markers are missing from styles.css.");
await writeFile(stylesPath, source.replace(pattern, block), "utf8");
