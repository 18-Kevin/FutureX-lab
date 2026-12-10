/*
 * The only bridge exposed to the sandboxed renderer. Each method maps to one
 * validated IPC handler; the renderer never receives ipcRenderer or Node APIs.
 *
 * Copyright (c) 2026 FutureX Lab. All rights reserved.
 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld('futurex', {
  getState: () => invoke('app:state'),
  saveSettings: (settings) => invoke('settings:save', settings),
  connectAccount: (payload) => invoke('account:connect', payload),
  disconnectAccount: () => invoke('account:disconnect'),

  analyzeMessage: (payload) => invoke('analysis:message', payload),
  analyzeLink: (payload) => invoke('analysis:link', payload),
  analyzeText: (payload) => invoke('analysis:text', payload),
  analyzeClipboard: () => invoke('clipboard:analyze'),

  pickFile: () => invoke('files:pick'),
  analyzeFile: (payload) => invoke('analysis:file', payload),

  listHistory: (payload) => invoke('history:list', payload),
  checkUpdates: () => invoke('updates:check'),
  openExternal: (url) => invoke('external:open', url),

  onClipboardResult: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('clipboard-result', listener);
    return () => ipcRenderer.removeListener('clipboard-result', listener);
  },
  onNavigate: (callback) => {
    const listener = (_event, view) => callback(view);
    ipcRenderer.on('navigate', listener);
    return () => ipcRenderer.removeListener('navigate', listener);
  }
});
