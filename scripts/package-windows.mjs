import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDirectory = path.join(root, 'dist');
const releaseDirectory = path.join(root, 'release');
const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const version = String(packageJson.version ?? '0.0.0');
const folderName = `Electronics-Master-Lab-${version}-windows`;
const outputDirectory = path.join(releaseDirectory, folderName);
const zipPath = path.join(releaseDirectory, `${folderName}.zip`);

function assetFile(source) {
  if (/^[a-z]+:/i.test(source)) throw new Error(`External asset is not supported offline: ${source}`);
  const relative = source.replace(/^\.?\//, '');
  const filename = path.resolve(distDirectory, relative);
  if (!filename.startsWith(`${path.resolve(distDirectory)}${path.sep}`)) throw new Error(`Asset escapes dist: ${source}`);
  return filename;
}

async function inlineProductionHtml() {
  let html = await readFile(path.join(distDirectory, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/gi)];
  for (const match of scripts) {
    const javascript = await readFile(assetFile(match[1]), 'utf8');
    const safeJavaScript = javascript.replace(/<\/script/gi, '<\\/script');
    html = html.replace(match[0], () => `<script type="module">${safeJavaScript}</script>`);
  }
  const stylesheets = [...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*>/gi)];
  for (const match of stylesheets) {
    const href = match[0].match(/\bhref="([^"]+)"/i)?.[1];
    if (!href) throw new Error(`Stylesheet has no href: ${match[0]}`);
    const css = await readFile(assetFile(href), 'utf8');
    html = html.replace(match[0], () => `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`);
  }
  // Vite may emit modulepreload links for another build configuration. They
  // are not needed once every entry asset has been inlined.
  html = html.replace(/<link\b[^>]*\brel="modulepreload"[^>]*>/gi, '');
  if (/<script\b[^>]*\bsrc=|<link\b[^>]*\brel="stylesheet"/i.test(html)) {
    throw new Error('Production HTML still contains an external script or stylesheet.');
  }
  return html.replace('<head>', `<head>\n    <meta name="eml-version" content="${version}" />\n    <meta name="eml-offline" content="true" />`);
}

const launcherCmd = `@echo off\r\nsetlocal\r\ncd /d "%~dp0"\r\necho Electronics Master Lab ${version} - portable offline release\r\necho Opening the lab in your default browser. No Node.js or server is required.\r\nif defined EML_LAUNCHER_PROBE (\r\n  rem CI diagnostic hook; normal launches use the default browser.\r\n  call "%EML_LAUNCHER_PROBE%" "%~dp0index.html"\r\n) else (\r\n  start "" "%~dp0index.html"\r\n)\r\nif errorlevel 1 (\r\n  echo Could not open the lab. Open index.html from this folder manually.\r\n  if not defined EML_LAUNCHER_PROBE pause\r\n)\r\nendlocal\r\n`;

const launcherPowerShell = `# Electronics Master Lab ${version} - alternate launcher\r\n$ErrorActionPreference = 'Stop'\r\n$root = $PSScriptRoot\r\nWrite-Host "Electronics Master Lab ${version} - portable offline release"\r\nif ($env:EML_LAUNCHER_PROBE) {\r\n  # CI diagnostic hook; normal launches open the default browser.\r\n  & $env:EML_LAUNCHER_PROBE (Join-Path $root 'index.html')\r\n} else {\r\n  Start-Process -FilePath (Join-Path $root 'index.html')\r\n}\r\n`;

const readme = `Electronics Master Lab ${version}\nPortable offline Windows release\n=======================================\n\nSTART\n1. Extract the complete ZIP folder to a writable location on this PC.\n2. Double-click START-WINDOWS.cmd. No administrator rights, Node.js,\n   Python, development tools, internet connection, or local server are needed.\n3. Your default browser opens index.html. If it does not open, open that\n   file directly from the extracted folder.\n\nSTART-WINDOWS.ps1 is an alternate launcher for PowerShell users.\n\nDATA AND BACKUPS\nThe lab uses browser-local storage. Storage behavior can vary by browser and\nby file location. Keep the extracted folder together and use Settings >\nExport full backup regularly. Restore that backup after moving the folder or\nclearing browser data. Project export/import remains available in Circuit Studio.\n\nOFFLINE\nAll application JavaScript and CSS are embedded in index.html. The lab does\nnot require a network simulation service. Browser update checks, if your\nbrowser displays them, are unrelated to the simulator.\n\nVERSION\n${version} / portable-windows-offline\n`;

const versionInfo = {
  name: 'Electronics Master Lab',
  version,
  release: 'portable-windows-offline',
  offline: true,
  entry: 'index.html',
  launcher: 'START-WINDOWS.cmd',
  requiresNodeAtRuntime: false,
};

// A small standards-compliant ZIP writer keeps packaging dependency-free.
const crcTable = Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  return crc >>> 0;
});
function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function dosDateTime(date = new Date()) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}
function zipFiles(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const { time, day } = dosDateTime();
  for (const { name, data } of files) {
    const nameBytes = Buffer.from(name, 'utf8');
    const compressed = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBytes, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBytes);
    offset += local.length + nameBytes.length + compressed.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputDirectory, { recursive: true });
const html = await inlineProductionHtml();
const files = [
  { name: 'index.html', data: Buffer.from(html, 'utf8') },
  { name: 'START-WINDOWS.cmd', data: Buffer.from(launcherCmd, 'utf8') },
  { name: 'START-WINDOWS.ps1', data: Buffer.from(launcherPowerShell, 'utf8') },
  { name: 'README.txt', data: Buffer.from(readme, 'utf8') },
  { name: 'version.json', data: Buffer.from(`${JSON.stringify(versionInfo, null, 2)}\n`, 'utf8') },
];
for (const file of files) await writeFile(path.join(outputDirectory, file.name), file.data);
const zipEntries = files.map((file) => ({ name: `${folderName}/${file.name}`, data: file.data }));
await writeFile(zipPath, zipFiles(zipEntries));
console.log(`Portable Windows release: ${path.relative(root, outputDirectory)}`);
console.log(`ZIP package: ${path.relative(root, zipPath)}`);
console.log(`Offline HTML: ${files[0].data.length} bytes; ZIP: ${zipEntries.length} files`);
