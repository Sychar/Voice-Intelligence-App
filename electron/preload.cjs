const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("everlast", {
  onHotkey: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on("everlast:hotkey", handler);
    return () => ipcRenderer.removeListener("everlast:hotkey", handler);
  },
  focus: () => ipcRenderer.invoke("everlast:focus"),
  hide: () => ipcRenderer.invoke("everlast:hide"),
  show: () => ipcRenderer.invoke("everlast:show"),
  autoPaste: () => ipcRenderer.invoke("everlast:auto-paste"),
  writeClipboardText: (text) => ipcRenderer.invoke("everlast:clipboard-write", { text }),
  readClipboardText: () => ipcRenderer.invoke("everlast:clipboard-read"),
  getHotkey: () => ipcRenderer.invoke("everlast:get-hotkey"),
  setHotkey: (accelerator) => ipcRenderer.invoke("everlast:set-hotkey", { accelerator }),
  exportPdf: (html) => ipcRenderer.invoke("everlast:export-pdf", { html }),
  getLicenseStatus: () => ipcRenderer.invoke("everlast:get-license-status"),
  activateLicense: (licenseKey) => ipcRenderer.invoke("everlast:activate-license", { licenseKey }),
  getConfig: () => ipcRenderer.invoke("everlast:get-config"),
  setOpenAIKey: (openaiApiKey) => ipcRenderer.invoke("everlast:set-openai-key", { openaiApiKey }),
  transcribe: (audio, mimeType, model) => ipcRenderer.invoke("everlast:transcribe", { audio, mimeType, model }),
  enrich: (payload) => ipcRenderer.invoke("everlast:enrich", payload),
  setRecordingState: (isRecording) => ipcRenderer.send("everlast:recording-state", { isRecording })
});
