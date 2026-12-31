'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const call = (channel) => (...a) => ipcRenderer.invoke(channel, ...a);
const on = (channel) => (fn) => ipcRenderer.on(channel, (_e, data) => fn(data));
contextBridge.exposeInMainWorld('fayzen', {
  start: call('start'), unlock: call('unlock'), install: call('install'), open: call('open'), refresh: call('refresh'), last: call('last'), makeKey: call('make-key'),
  copy: (t) => ipcRenderer.send('copy', t), installUpdate: () => ipcRenderer.send('install-update'), setFrame: (f) => ipcRenderer.send('frame', f),
  onApps: on('apps'), onUpdate: on('update'),
});
