import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({
  app: {
    getVersion: () => '0.2.17',
    getPath: () => '',
    isPackaged: false,
  },
  shell: {
    openPath: vi.fn(),
  },
}));

import { isNewerVersion } from '../updater';
import {
  buildUpdaterLauncherCommand,
  buildUpdaterPowerShellScript,
  isTrustedDownloadUrl,
  parseSha256Text,
  resolveInstallLayout,
  selectReleaseAssets,
  validateExtractedPayload,
} from '../updaterHelpers';

describe('isNewerVersion', () => {
  it('detects newer minor and patch versions', () => {
    expect(isNewerVersion('0.2.10', '0.2.9')).toBe(true);
    expect(isNewerVersion('0.3.0', '0.2.16')).toBe(true);
    expect(isNewerVersion('1.0.0', '0.9.99')).toBe(true);
  });

  it('handles v-prefix', () => {
    expect(isNewerVersion('v0.2.17', '0.2.16')).toBe(true);
    expect(isNewerVersion('v0.2.16', 'v0.2.16')).toBe(false);
  });

  it('returns false for equal or older versions', () => {
    expect(isNewerVersion('0.2.16', '0.2.16')).toBe(false);
    expect(isNewerVersion('0.2.15', '0.2.16')).toBe(false);
    expect(isNewerVersion('0.1.99', '0.2.0')).toBe(false);
  });
});

describe('selectReleaseAssets', () => {
  it('selects exact Pulse-Overlay-portable.zip and .sha256 assets', () => {
    const selected = selectReleaseAssets([
      {
        name: 'other-archive.zip',
        browser_download_url: 'https://github.com/org/repo/releases/download/v1/other-archive.zip',
      },
      {
        name: 'Pulse-Overlay-portable.zip',
        browser_download_url:
          'https://github.com/org/repo/releases/download/v1/Pulse-Overlay-portable.zip',
        digest: `sha256:${'a'.repeat(64)}`,
      },
      {
        name: 'Pulse-Overlay-portable.zip.sha256',
        browser_download_url:
          'https://github.com/org/repo/releases/download/v1/Pulse-Overlay-portable.zip.sha256',
      },
    ]);

    expect(selected.downloadUrl).toBe(
      'https://github.com/org/repo/releases/download/v1/Pulse-Overlay-portable.zip'
    );
    expect(selected.sha256Url).toBe(
      'https://github.com/org/repo/releases/download/v1/Pulse-Overlay-portable.zip.sha256'
    );
    expect(selected.digestSha256).toBe('a'.repeat(64));
  });

  it('does NOT fall back to arbitrary .zip or .exe assets', () => {
    const selected = selectReleaseAssets([
      {
        name: 'source-backup.zip',
        browser_download_url: 'https://github.com/org/repo/releases/download/v1/source-backup.zip',
      },
      {
        name: 'Pulse-Overlay-0.2.17-setup.exe',
        browser_download_url: 'https://github.com/org/repo/releases/download/v1/setup.exe',
      },
    ]);

    expect(selected.downloadUrl).toBeNull();
    expect(selected.sha256Url).toBeNull();
    expect(selected.digestSha256).toBeNull();
  });
});

describe('parseSha256Text', () => {
  const validHex = '0123456789abcdef'.repeat(4);

  it('parses bare hash, sha256sum format, uppercase, and UTF-8 BOM', () => {
    expect(parseSha256Text(validHex)).toBe(validHex);
    expect(parseSha256Text(`\uFEFF${validHex.toUpperCase()}  Pulse-Overlay-portable.zip\r\n`)).toBe(
      validHex
    );
    expect(parseSha256Text(`${validHex} *Pulse-Overlay-portable.zip`)).toBe(validHex);
  });

  it('returns null for malformed content', () => {
    expect(parseSha256Text('')).toBeNull();
    expect(parseSha256Text('not-a-hash')).toBeNull();
    expect(parseSha256Text('abcd1234')).toBeNull();
  });
});

describe('isTrustedDownloadUrl', () => {
  it('accepts GitHub HTTPS URLs only', () => {
    expect(isTrustedDownloadUrl('https://github.com/ShockArtur/Pulse-Overlay/releases/latest')).toBe(
      true
    );
    expect(
      isTrustedDownloadUrl('https://objects.githubusercontent.com/github-production-release-asset/1')
    ).toBe(true);
    expect(isTrustedDownloadUrl('http://github.com/ShockArtur/Pulse-Overlay')).toBe(false);
    expect(isTrustedDownloadUrl('https://evil.example.com/github.com/file.zip')).toBe(false);
    expect(isTrustedDownloadUrl('not-a-url')).toBe(false);
  });
});

describe('validateExtractedPayload', () => {
  it('validates nested app/ payload', () => {
    const extractDir = 'C:\\Temp\\pulse-update\\extracted';
    const existing = new Set([
      join(extractDir, 'app'),
      join(extractDir, 'app', 'Pulse Overlay.exe'),
      join(extractDir, 'app', 'resources', 'app.asar'),
    ]);
    const res = validateExtractedPayload(extractDir, (p) => existing.has(p));
    expect(res.valid).toBe(true);
    expect(res.missing).toEqual([]);
    expect(res.payloadAppDir).toBe(join(extractDir, 'app'));
  });

  it('detects missing app.asar or executable', () => {
    const extractDir = 'C:\\Temp\\pulse-update\\extracted';
    const existing = new Set([
      join(extractDir, 'app'),
      join(extractDir, 'app', 'Pulse Overlay.exe'),
    ]);
    const res = validateExtractedPayload(extractDir, (p) => existing.has(p));
    expect(res.valid).toBe(false);
    expect(res.missing).toEqual([join('resources', 'app.asar')]);
  });
});

describe('resolveInstallLayout', () => {
  it('preserves nested app/ and Launcher.exe layout', () => {
    const installRoot = 'C:\\Проекты\\Pulse Overlay';
    const execPath = join(installRoot, 'app', 'Pulse Overlay.exe');
    const extractDir = 'C:\\Temp\\stage\\extracted';
    const launcher = join(installRoot, 'Pulse Overlay Launcher.exe');

    const existing = new Set([join(extractDir, 'app', 'Pulse Overlay.exe'), launcher]);
    const layout = resolveInstallLayout(execPath, extractDir, (p) => existing.has(p));

    expect(layout.isNestedApp).toBe(true);
    expect(layout.installRoot).toBe(installRoot);
    expect(layout.sourceDir).toBe(extractDir);
    expect(layout.relaunchTarget).toBe(launcher);
  });

  it('handles flat installation without Launcher.exe', () => {
    const installRoot = 'C:\\Проекты\\Pulse Overlay';
    const execPath = join(installRoot, 'Pulse Overlay.exe');
    const extractDir = 'C:\\Temp\\stage\\extracted';

    const existing = new Set([join(extractDir, 'app', 'Pulse Overlay.exe')]);
    const layout = resolveInstallLayout(execPath, extractDir, (p) => existing.has(p));

    expect(layout.isNestedApp).toBe(false);
    expect(layout.installRoot).toBe(installRoot);
    expect(layout.sourceDir).toBe(join(extractDir, 'app'));
    expect(layout.relaunchTarget).toBe(execPath);
  });
});

describe('buildUpdaterPowerShellScript', () => {
  it('generates script with escaped Cyrillic/spaced paths, PID wait, markers, and rollback', () => {
    const script = buildUpdaterPowerShellScript({
      parentPid: 4242,
      installRoot: "C:\\Пользователи\\O'Neil\\Проекты\\Pulse Overlay",
      sourceDir: 'C:\\Temp\\stage\\extracted',
      backupDir: 'C:\\Temp\\stage\\backup',
      stageDir: 'C:\\Temp\\stage',
      relaunchTarget: "C:\\Пользователи\\O'Neil\\Проекты\\Pulse Overlay\\Pulse Overlay Launcher.exe",
      logPath: 'C:\\Users\\WORK\\AppData\\Local\\PulseOverlay\\logs\\update.log',
      statusPath: 'C:\\Users\\WORK\\AppData\\Local\\PulseOverlay\\logs\\last-update.json',
      startedMarkerPath: 'C:\\Temp\\stage\\update.started',
      okMarkerPath: 'C:\\Users\\WORK\\AppData\\Local\\PulseOverlay\\logs\\update.ok',
      waitPidTimeoutSec: 30,
      okTimeoutSec: 60,
      targetVersion: '0.2.18',
    });

    expect(script).toContain("C:\\Пользователи\\O''Neil\\Проекты\\Pulse Overlay");
    expect(script).toContain('$parentPid = 4242');
    expect(script).toContain('$waitPidTimeoutSec = 30');
    expect(script).toContain('$okTimeoutSec = 60');
    expect(script).toContain('Wait-Process -Id $parentPid -Timeout $waitPidTimeoutSec');
    expect(script).toContain('$startedMarker');
    expect(script).toContain('$okMarker');
    expect(script).toContain('if ($copyCode -ge 8)');
    expect(script).toContain("/XD 'pulse-profile'");
  });

  it('builds detached Start-Process launcher command with escaped Cyrillic and spaces', () => {
    const cmd = buildUpdaterLauncherCommand(
      "C:\\Пользователи\\O'Neil\\Temp\\stage папка\\apply-update.ps1"
    );
    expect(cmd).toContain("Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden");
    expect(cmd).toContain('-ExecutionPolicy Bypass -NoProfile -NonInteractive -WindowStyle Hidden -File');
    expect(cmd).toContain("C:\\Пользователи\\O''Neil\\Temp\\stage папка\\apply-update.ps1");
  });
});
