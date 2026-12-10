/*
 * FutureX Lab desktop main process.
 *
 * The renderer is sandboxed and has no Node access. All filesystem, clipboard,
 * network and notification work happens here behind narrow IPC handlers.
 * Detection runs locally in this process; account sync is optional and only
 * happens when the user presses a save action.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */

import {
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  app,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  nativeImage,
  safeStorage,
  session,
  shell
} from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ENGINE_VERSION,
  analyzeFileBuffer,
  modelInfo,
  scanLink,
  scanMessage,
  scanText
} from './analysis.mjs';
import { DesktopStore } from './store.mjs';
import { listHistory, normalizeApiBase, saveAnalysis, testToken } from './sync.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(here, '..');
const ASSETS = path.join(APP_ROOT, 'assets');
const RENDERER = path.join(APP_ROOT, 'renderer', 'index.html');
const UPDATE_FEED = updateFeedUrl(process.env.FUTUREX_UPDATE_FEED);

function updateFeedUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) {
      return url.href;
    }
  } catch {
    // A missing or invalid feed leaves offline use and manual updates available.
  }
  return '';
}

let mainWindow = null;
let tray = null;
let store = null;
let isQuitting = false;
let shortcutRegistered = false;
let trayHintShown = false;
const pickedFiles = new Map();

app.setAppUserModelId('com.futurexlab.desktop');

if (process.env.FUTUREX_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.FUTUREX_USER_DATA));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
}

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function notify(title, body) {
  if (!store?.settings?.notify) return;
  if (!Notification.isSupported()) return;
  const notification = new Notification({
    title: String(title).slice(0, 120),
    body: String(body).slice(0, 240),
    icon: path.join(ASSETS, 'icon.png')
  });
  notification.on('click', showWindow);
  notification.show();
}

function apiBase() {
  return normalizeApiBase(store.settings.apiBase);
}

function token() {
  return store.getToken();
}

async function maybeSave(kind, payload) {
  if (!token()) {
    return { saved: false, error: 'Connect an account to save this result.' };
  }
  try {
    const analysis = await saveAnalysis(apiBase(), token(), kind, payload);
    return { saved: true, analysis };
  } catch (error) {
    return { saved: false, error: error.message };
  }
}

function resultForClipboard() {
  const text = clipboard.readText().trim();
  if (!text) {
    notify('Clipboard is empty', 'Copy a message or selected text first, then run the check again.');
    return { ok: false, error: 'The clipboard does not contain any text.' };
  }
  if (text.length > 20000) {
    notify('Selection too long', 'Copy up to 20,000 characters at a time.');
    return { ok: false, error: 'The clipboard text is longer than 20,000 characters.' };
  }

  const scan = /^https?:\/\/\S+$/i.test(text)
    ? scanLink(text, { locale: store.settings.locale })
    : scanMessage(text, { locale: store.settings.locale });
  if (!scan.ok) {
    notify('Check failed', scan.error);
    return scan;
  }

  const { result } = scan;
  const top = result.evidence?.[0];
  notify(
    `FutureX Lab - ${result.label}`,
    `Risk score ${result.score}/100${top ? ` - ${top.title}` : ''}. Open the app for evidence and next steps.`
  );
  send('clipboard-result', { result, characters: text.length });
  return { ok: true, result };
}

function analyzeClipboard() {
  showWindow();
  return resultForClipboard();
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(ASSETS, 'tray.png'));
  tray = new Tray(icon);

  const menu = Menu.buildFromTemplate([
    { label: 'Open FutureX Lab', click: showWindow },
    {
      label: 'Check clipboard locally',
      accelerator: 'CommandOrControl+Shift+F',
      click: analyzeClipboard
    },
    { type: 'separator' },
    {
      label: 'Settings',
      click: () => {
        showWindow();
        send('navigate', 'settings');
      }
    },
    { type: 'separator' },
    {
      label: 'Quit FutureX Lab',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setToolTip('FutureX Lab - offline scam checks');
  tray.setContextMenu(menu);
  tray.on('click', showWindow);
}

function createMenu() {
  const isDev = !app.isPackaged;
  const template = [
    ...(process.platform === 'darwin'
      ? [{ role: 'appMenu' }]
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Check clipboard',
          accelerator: 'CommandOrControl+Shift+F',
          click: analyzeClipboard
        },
        { type: 'separator' },
        {
          label: 'Quit',
          click: () => {
            isQuitting = true;
            app.quit();
          }
        }
      ]
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        ...(isDev ? [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }] : []),
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Privacy policy',
          click: () => shell.openExternal(`${apiBaseSafe()}/privacy`)
        },
        {
          label: 'FutureX Lab on GitHub',
          click: () => shell.openExternal('https://github.com/18-Kevin/FutureX-lab')
        }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function apiBaseSafe() {
  try {
    return apiBase();
  } catch {
    return 'http://localhost:3000';
  }
}

function assertSender(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents) {
    throw new Error('Request rejected.');
  }
}

function currentState() {
  return {
    version: app.getVersion(),
    engineVersion: ENGINE_VERSION,
    model: modelInfo(),
    platform: process.platform,
    packaged: app.isPackaged,
    settings: store.settings,
    hasToken: store.hasToken(),
    tokenPersisted: store.tokenPersisted,
    encryptionAvailable: store.encryptionAvailable,
    updateFeedConfigured: Boolean(UPDATE_FEED),
    shortcutRegistered,
    limits: {
      messageChars: 20000,
      textChars: 60000,
      fileBytes: 18 * 1024 * 1024
    }
  };
}

function registerIpc() {
  ipcMain.handle('app:state', (event) => {
    assertSender(event);
    return currentState();
  });

  ipcMain.handle('settings:save', (event, patch) => {
    assertSender(event);
    store.updateSettings(patch || {});
    return currentState();
  });

  ipcMain.handle('account:connect', async (event, payload = {}) => {
    assertSender(event);
    const base = normalizeApiBase(payload.apiBase || store.settings.apiBase);
    const rawToken = typeof payload.token === 'string' ? payload.token.trim() : '';
    if (!rawToken) return { ok: false, error: 'Paste an app token created on the FutureX Lab website.' };
    if (rawToken.length < 20 || rawToken.length > 256 || /\s/.test(rawToken)) {
      return { ok: false, error: 'That does not look like a valid app token.' };
    }

    try {
      const user = await testToken(base, rawToken);
      store.updateSettings({ apiBase: base });
      store.setToken(rawToken);
      return { ok: true, user, state: currentState() };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('account:disconnect', (event) => {
    assertSender(event);
    store.clearToken();
    return currentState();
  });

  ipcMain.handle('analysis:message', async (event, payload = {}) => {
    assertSender(event);
    const channel = payload.channel === 'email' || payload.channel === 'sms' ? payload.channel : 'auto';
    const options = { locale: store.settings.locale, channel };
    const scan = scanMessage(payload.text, options);
    if (!scan.ok) return scan;
    const sync = payload.save ? await maybeSave('message', { input: String(payload.text), ...options }) : null;
    return { ok: true, result: scan.result, sync };
  });

  ipcMain.handle('analysis:link', async (event, payload = {}) => {
    assertSender(event);
    const scan = scanLink(payload.url, { locale: store.settings.locale });
    if (!scan.ok) return scan;
    const sync = payload.save ? await maybeSave('link', { input: String(payload.url), locale: store.settings.locale }) : null;
    return { ok: true, result: scan.result, sync };
  });

  ipcMain.handle('analysis:text', async (event, payload = {}) => {
    assertSender(event);
    const scan = scanText(payload.text);
    if (!scan.ok) return scan;
    const sync = payload.save ? await maybeSave('text', { text: String(payload.text) }) : null;
    return { ok: true, result: scan.result, sync };
  });

  ipcMain.handle('clipboard:analyze', (event) => {
    assertSender(event);
    return resultForClipboard();
  });

  ipcMain.handle('files:pick', async (event) => {
    assertSender(event);
    const selection = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose a file to inspect',
      properties: ['openFile'],
      filters: [
        {
          name: 'Supported files',
          extensions: [
            'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif',
            'mp4', 'mov', 'webm', 'mkv', 'm4v',
            'pdf', 'docx', 'pptx', 'txt', 'md', 'markdown', 'csv', 'json', 'html', 'htm', 'rtf'
          ]
        },
        { name: 'All files', extensions: ['*'] }
      ]
    });

    if (selection.canceled || !selection.filePaths.length) return { ok: false, canceled: true };

    const filePath = selection.filePaths[0];
    let stats;
    try {
      stats = fs.statSync(filePath);
    } catch {
      return { ok: false, error: 'That file could not be read.' };
    }
    if (!stats.isFile()) return { ok: false, error: 'Choose a single file.' };
    if (stats.size > 18 * 1024 * 1024) {
      return { ok: false, error: 'That file is over 18 MB. Choose a smaller file.' };
    }

    const fileName = path.basename(filePath);
    const mimeType = mimeFor(fileName);
    const fileToken = randomUUID();
    pickedFiles.set(fileToken, { path: filePath, fileName, mimeType, size: stats.size, added: Date.now() });

    for (const [key, entry] of pickedFiles) {
      if (Date.now() - entry.added > 30 * 60 * 1000) pickedFiles.delete(key);
    }

    return { ok: true, file: { token: fileToken, fileName, mimeType, size: stats.size } };
  });

  ipcMain.handle('analysis:file', async (event, payload = {}) => {
    assertSender(event);
    const entry = pickedFiles.get(String(payload.fileToken || ''));
    if (!entry) return { ok: false, error: 'Choose the file again before analysing it.' };

    let buffer;
    try {
      buffer = fs.readFileSync(entry.path);
    } catch {
      return { ok: false, error: 'That file could not be read.' };
    }

    const analysis = analyzeFileBuffer(buffer, { fileName: entry.fileName, mimeType: entry.mimeType });
    if (!analysis.ok) return analysis;

    let sync = null;
    if (payload.save) {
      sync = await maybeSave(analysis.kind, {
        fileName: entry.fileName,
        mimeType: entry.mimeType,
        data: buffer.toString('base64')
      });
    }

    return { ok: true, kind: analysis.kind, result: analysis.result, sync };
  });

  ipcMain.handle('history:list', async (event, payload = {}) => {
    assertSender(event);
    if (!token()) return { ok: false, error: 'Connect an account to load saved history.' };
    try {
      const data = await listHistory(apiBase(), token(), {
        type: typeof payload.type === 'string' ? payload.type : 'all',
        limit: Math.min(Math.max(Number(payload.limit) || 30, 1), 100)
      });
      return { ok: true, ...data };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('updates:check', async (event) => {
    assertSender(event);
    if (!app.isPackaged) {
      return { status: 'development', message: 'Update checks are only available in an installed build.' };
    }
    if (!UPDATE_FEED) {
      return {
        status: 'unconfigured',
        message: 'No update feed is configured for this build. Install a newer signed build to update.'
      };
    }

    try {
      const { autoUpdater } = await import('electron-updater');
      autoUpdater.autoDownload = false;
      autoUpdater.setFeedURL({ provider: 'generic', url: UPDATE_FEED });
      const result = await autoUpdater.checkForUpdates();
      const available = result?.updateInfo?.version && result.updateInfo.version !== app.getVersion();
      return available
        ? {
            status: 'available',
            message: `Version ${result.updateInfo.version} is available. Download it from your release channel and verify the signature before installing.`
          }
        : { status: 'current', message: 'You are running the latest configured version.' };
    } catch {
      return { status: 'failed', message: 'The update feed could not be reached. Try again later.' };
    }
  });

  ipcMain.handle('external:open', async (event, url) => {
    assertSender(event);
    try {
      const parsed = new URL(String(url));
      if (!['https:', 'http:'].includes(parsed.protocol)) return { ok: false };
      await shell.openExternal(parsed.toString());
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });
}

function mimeFor(fileName) {
  const ext = fileName.toLowerCase().split('.').pop();
  const map = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    avif: 'image/avif',
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
    mkv: 'video/x-matroska',
    pdf: 'application/pdf',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    txt: 'text/plain',
    md: 'text/markdown',
    markdown: 'text/markdown',
    csv: 'text/csv',
    json: 'application/json',
    html: 'text/html',
    htm: 'text/html',
    rtf: 'application/rtf'
  };
  return map[ext] || 'application/octet-stream';
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 880,
    minHeight: 620,
    show: false,
    backgroundColor: '#f2efe6',
    title: 'FutureX Lab',
    icon: path.join(ASSETS, 'icon.png'),
    webPreferences: {
      preload: path.join(here, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  mainWindow.loadFile(RENDERER);
  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.on('close', (event) => {
    if (isQuitting) return;
    event.preventDefault();
    mainWindow.hide();
    if (!trayHintShown) {
      trayHintShown = true;
      notify('FutureX Lab is still running', 'Checks stay available from the tray. Choose Quit in the tray menu to exit.');
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (['https:', 'http:'].includes(parsed.protocol)) shell.openExternal(parsed.toString());
    } catch {
      /* ignore malformed URLs */
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file:')) event.preventDefault();
  });
}

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform === 'darwin') return;
  // The app stays alive in the tray until the user explicitly quits.
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.whenReady().then(() => {
  store = new DesktopStore(app.getPath('userData'), { encryption: safeStorage });

  // Deny page permissions before any content loads. The desktop UI needs none.
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  session.defaultSession.setPermissionCheckHandler(() => false);

  registerIpc();
  createMenu();
  createWindow();
  createTray();

  shortcutRegistered = globalShortcut.register('CommandOrControl+Shift+F', analyzeClipboard);
  if (!shortcutRegistered) {
    console.warn('Global shortcut CommandOrControl+Shift+F is already in use.');
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else showWindow();
  });
});
