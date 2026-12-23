#!/usr/bin/env node
/**
 * Downloads, verifies (SHA-256), and prepares the bundled network tools
 * packaged inside Advantun Hub installers for Windows and Linux:
 *   - The Dude 7.14.3 (dude.exe + required DLLs)
 *   - WinBox 4 (v4.5 native Windows & native Linux)
 *   - WinBox 3 Legacy (v3.41 winbox64.exe — native on Windows, via Wine on Linux)
 *   - PuTTY (v0.85 putty.exe — native on Windows; Linux .deb also depends on native putty,
 *     with putty.exe bundled as a Wine fallback for AppImage/other distros)
 *
 * Usage:
 *   node scripts/prepare-bundled-tools.mjs [--platform win32|linux|all] [--force]
 */

import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CACHE_DIR = path.join(ROOT_DIR, '.cache', 'bundled-tools');
const OUT_BASE = path.join(ROOT_DIR, 'bundled-tools');

const TOOL_SPECS = {
  thedude: {
    version: '7.14.3',
    fileName: 'dude-install-7.14.3.exe',
    url: 'https://download.mikrotik.com/routeros/7.14.3/dude-install-7.14.3.exe',
    sha256: 'e4d7b6c4a89c57ca844f5b1ff187995b453d64c86de2769048bb69cd00be4c36',
  },
  winbox4Win: {
    version: '4.5',
    fileName: 'WinBox_Windows_4.5.zip',
    url: 'https://download.mikrotik.com/routeros/winbox/4.5/WinBox_Windows.zip',
    sha256: 'c98c23f4d7e9e3c68264a79967e59ede8defc86e4c7af3c7eae05d071ea867fd',
  },
  winbox4Linux: {
    version: '4.5',
    fileName: 'WinBox_Linux_4.5.zip',
    url: 'https://download.mikrotik.com/routeros/winbox/4.5/WinBox_Linux.zip',
    sha256: '5192817089eb91ac5d03edc68661b2603ef81f8098627ab4fd9425b6cc7546a2',
  },
  winbox3: {
    version: '3.41',
    fileName: 'winbox64-3.41.exe',
    url: 'https://download.mikrotik.com/routeros/winbox/3.41/winbox64.exe',
    sha256: '8bc3ecf1f35952600ecb1a380c38c88e9d63c081a32204fd094d588230070bf6',
  },
  puttyWin: {
    version: '0.85',
    fileName: 'putty-w64-0.85.exe',
    url: 'https://the.earth.li/~sgtatham/putty/0.85/w64/putty.exe',
    sha256: 'd01fdb5aae8f112526040a39b0bfb9e27d813003178645e65f8d1cfdb2a26c87',
  },
};

function parseArgs(argv) {
  let platform = process.platform === 'win32' ? 'win32' : 'linux';
  let force = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--force') {
      force = true;
    } else if (arg === '--platform' && argv[i + 1]) {
      platform = argv[++i].toLowerCase();
    } else if (arg.startsWith('--platform=')) {
      platform = arg.slice('--platform='.length).toLowerCase();
    }
  }
  if (!['win32', 'win', 'windows', 'linux', 'all'].includes(platform)) {
    throw new Error(`Unsupported --platform value: ${platform} (use win32, linux, or all)`);
  }
  if (platform === 'win' || platform === 'windows') platform = 'win32';
  return { platform, force };
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
}

function downloadFile(url, destPath, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 8) {
      reject(new Error(`Too many redirects for ${url}`));
      return;
    }
    const parsed = new URL(url);
    const mod = parsed.protocol === 'http:' ? http : https;
    const req = mod.get(
      {
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        path: `${parsed.pathname}${parsed.search}`,
        headers: { 'User-Agent': 'AdvantunHub-Builder/1.0' },
        timeout: 60_000,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          const nextUrl = new URL(res.headers.location, url).toString();
          downloadFile(nextUrl, destPath, redirects + 1).then(resolve, reject);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`HTTP ${status} downloading ${url}`));
          return;
        }
        const tmpPath = `${destPath}.tmp-${process.pid}`;
        const out = fs.createWriteStream(tmpPath);
        res.pipe(out);
        out.on('finish', () => {
          out.close(() => {
            fs.renameSync(tmpPath, destPath);
            resolve();
          });
        });
        out.on('error', (err) => {
          try { fs.unlinkSync(tmpPath); } catch {}
          reject(err);
        });
        res.on('error', (err) => {
          try { fs.unlinkSync(tmpPath); } catch {}
          reject(err);
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error(`Timeout downloading ${url}`)));
    req.on('error', reject);
  });
}

async function ensureCached(spec, force) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const target = path.join(CACHE_DIR, spec.fileName);

  if (!force && fs.existsSync(target)) {
    const existingHash = await sha256File(target);
    if (existingHash === spec.sha256) {
      console.log(`  [cache] ${spec.fileName} (v${spec.version}) verified`);
      return target;
    }
    console.warn(`  [cache] ${spec.fileName} checksum mismatch, re-downloading...`);
  }

  console.log(`  [fetch] ${spec.url}`);
  await downloadFile(spec.url, target);
  const actualHash = await sha256File(target);
  if (actualHash !== spec.sha256) {
    try { fs.unlinkSync(target); } catch {}
    throw new Error(
      `SHA-256 mismatch for ${spec.fileName}: expected ${spec.sha256}, got ${actualHash}`,
    );
  }
  console.log(`  [ok]    ${spec.fileName} verified (${actualHash.slice(0, 12)}...)`);
  return target;
}

function find7zBinary() {
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(ROOT_DIR, 'node_modules', 'electron-winstaller', 'vendor', '7z-x64.exe'),
          path.join(ROOT_DIR, 'node_modules', 'electron-winstaller', 'vendor', '7z.exe'),
          path.join(process.env['ProgramFiles'] || 'C:\\Program Files', '7-Zip', '7z.exe'),
          path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', '7-Zip', '7z.exe'),
          '7z.exe',
          '7z',
        ]
      : ['7z', '7zz', '7za'];

  for (const bin of candidates) {
    if (bin.includes(path.sep) && !fs.existsSync(bin)) continue;
    try {
      execFileSync(bin, ['--help'], { stdio: 'ignore', timeout: 5000 });
      return bin;
    } catch {
      // try next
    }
  }
  return null;
}

function extractArchive(archivePath, destDir) {
  fs.rmSync(destDir, { recursive: true, force: true });
  fs.mkdirSync(destDir, { recursive: true });

  const sevenZip = find7zBinary();
  if (sevenZip) {
    execFileSync(sevenZip, ['x', '-y', `-o${destDir}`, archivePath], {
      stdio: 'pipe',
      timeout: 120_000,
    });
    return;
  }

  if (archivePath.toLowerCase().endsWith('.zip')) {
    if (process.platform === 'win32') {
      execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${destDir.replace(/'/g, "''")}' -Force`,
        ],
        { stdio: 'pipe', timeout: 120_000 },
      );
      return;
    }
    execFileSync('unzip', ['-qo', archivePath, '-d', destDir], {
      stdio: 'pipe',
      timeout: 120_000,
    });
    return;
  }

  throw new Error(
    `7-Zip (7z/7za) is required to extract ${path.basename(archivePath)}. ` +
      (process.platform === 'linux'
        ? 'Install it with: sudo apt-get install p7zip-full'
        : 'Run npm install or install 7-Zip.'),
  );
}

function cleanDudeExtraction(dudeDir) {
  for (const unwanted of ['uninstall.exe.nsis', '$PLUGINSDIR']) {
    const p = path.join(dudeDir, unwanted);
    if (fs.existsSync(p)) {
      fs.rmSync(p, { recursive: true, force: true });
    }
  }
  const dudeExe = path.join(dudeDir, 'dude.exe');
  if (!fs.existsSync(dudeExe)) {
    throw new Error(`Extraction failed: dude.exe not found in ${dudeDir}`);
  }
}

async function prepareWindows(force) {
  console.log('\n==> Preparing bundled tools for Windows (x64)...');
  const outDir = path.join(OUT_BASE, 'win32');
  fs.mkdirSync(outDir, { recursive: true });

  const [dudeInstaller, wb4Zip, wb3Exe, puttyExe] = await Promise.all([
    ensureCached(TOOL_SPECS.thedude, force),
    ensureCached(TOOL_SPECS.winbox4Win, force),
    ensureCached(TOOL_SPECS.winbox3, force),
    ensureCached(TOOL_SPECS.puttyWin, force),
  ]);

  // 1. The Dude 7.14.3
  const dudeDir = path.join(outDir, 'thedude');
  if (force || !fs.existsSync(path.join(dudeDir, 'dude.exe'))) {
    console.log('  [extract] The Dude 7.14.3 -> bundled-tools/win32/thedude/');
    extractArchive(dudeInstaller, dudeDir);
    cleanDudeExtraction(dudeDir);
  }

  // 2. WinBox 4 (Windows)
  const wb4Dir = path.join(outDir, 'winbox4');
  if (force || !fs.existsSync(path.join(wb4Dir, 'WinBox.exe'))) {
    console.log('  [extract] WinBox 4.5 (Windows) -> bundled-tools/win32/winbox4/');
    extractArchive(wb4Zip, wb4Dir);
    if (!fs.existsSync(path.join(wb4Dir, 'WinBox.exe'))) {
      throw new Error(`WinBox.exe not found in ${wb4Dir}`);
    }
  }

  // 3. WinBox 3 Legacy (64-bit)
  const wb3Dir = path.join(outDir, 'winbox3');
  fs.mkdirSync(wb3Dir, { recursive: true });
  fs.copyFileSync(wb3Exe, path.join(wb3Dir, 'winbox64.exe'));

  // 4. PuTTY (64-bit)
  const puttyDir = path.join(outDir, 'putty');
  fs.mkdirSync(puttyDir, { recursive: true });
  fs.copyFileSync(puttyExe, path.join(puttyDir, 'putty.exe'));

  const manifest = {
    platform: 'win32',
    generatedAt: new Date().toISOString(),
    tools: {
      thedude: { version: TOOL_SPECS.thedude.version, relativePath: 'thedude/dude.exe', runtime: 'native' },
      winbox4: { version: TOOL_SPECS.winbox4Win.version, relativePath: 'winbox4/WinBox.exe', runtime: 'native' },
      winbox3: { version: TOOL_SPECS.winbox3.version, relativePath: 'winbox3/winbox64.exe', runtime: 'native' },
      putty: { version: TOOL_SPECS.puttyWin.version, relativePath: 'putty/putty.exe', runtime: 'native' },
    },
  };
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
  console.log('  [ready] Windows bundled tools ready at bundled-tools/win32/');
}

async function prepareLinux(force) {
  console.log('\n==> Preparing bundled tools for Linux (x64)...');
  const outDir = path.join(OUT_BASE, 'linux');
  fs.mkdirSync(outDir, { recursive: true });

  const [dudeInstaller, wb4Zip, wb3Exe, puttyExe] = await Promise.all([
    ensureCached(TOOL_SPECS.thedude, force),
    ensureCached(TOOL_SPECS.winbox4Linux, force),
    ensureCached(TOOL_SPECS.winbox3, force),
    ensureCached(TOOL_SPECS.puttyWin, force),
  ]);

  // 1. The Dude 7.14.3 (Windows client executed via Wine on Linux)
  const dudeDir = path.join(outDir, 'thedude');
  if (force || !fs.existsSync(path.join(dudeDir, 'dude.exe'))) {
    console.log('  [extract] The Dude 7.14.3 -> bundled-tools/linux/thedude/');
    extractArchive(dudeInstaller, dudeDir);
    cleanDudeExtraction(dudeDir);
  }

  // 2. WinBox 4 (Native Linux x64 ELF binary)
  const wb4Dir = path.join(outDir, 'winbox4');
  const wb4Bin = path.join(wb4Dir, 'WinBox');
  if (force || !fs.existsSync(wb4Bin)) {
    console.log('  [extract] WinBox 4.5 (Linux native) -> bundled-tools/linux/winbox4/');
    extractArchive(wb4Zip, wb4Dir);
    if (!fs.existsSync(wb4Bin)) {
      throw new Error(`WinBox binary not found in ${wb4Dir}`);
    }
  }
  try {
    fs.chmodSync(wb4Bin, 0o755);
  } catch {
    // ignore on filesystems that don't support POSIX modes
  }

  // 3. WinBox 3 Legacy (Windows 64-bit binary executed via Wine on Linux)
  const wb3Dir = path.join(outDir, 'winbox3');
  fs.mkdirSync(wb3Dir, { recursive: true });
  fs.copyFileSync(wb3Exe, path.join(wb3Dir, 'winbox64.exe'));

  // 4. PuTTY (Wine fallback when native /usr/bin/putty isn't installed, e.g. portable AppImage)
  const puttyDir = path.join(outDir, 'putty');
  fs.mkdirSync(puttyDir, { recursive: true });
  fs.copyFileSync(puttyExe, path.join(puttyDir, 'putty.exe'));

  const manifest = {
    platform: 'linux',
    generatedAt: new Date().toISOString(),
    tools: {
      thedude: { version: TOOL_SPECS.thedude.version, relativePath: 'thedude/dude.exe', runtime: 'wine' },
      winbox4: { version: TOOL_SPECS.winbox4Linux.version, relativePath: 'winbox4/WinBox', runtime: 'native' },
      winbox3: { version: TOOL_SPECS.winbox3.version, relativePath: 'winbox3/winbox64.exe', runtime: 'wine' },
      putty: {
        version: TOOL_SPECS.puttyWin.version,
        relativePath: 'putty/putty.exe',
        runtime: 'native-preferred-or-wine',
      },
    },
  };
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf-8');
  console.log('  [ready] Linux bundled tools ready at bundled-tools/linux/');
}

async function main() {
  const { platform, force } = parseArgs(process.argv.slice(2));
  if (platform === 'all' || platform === 'win32') {
    await prepareWindows(force);
  }
  if (platform === 'all' || platform === 'linux') {
    await prepareLinux(force);
  }
  console.log('\nAll requested bundled tools are prepared.');
}

main().catch((err) => {
  console.error('[prepare-bundled-tools] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
