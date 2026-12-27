// The page's only way to the backend.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("backend", { invoke: (command, args) => ipcRenderer.invoke("invoke", command, args) });
