const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("thinkingRoomDesktop", {
  getFullScreen: () => ipcRenderer.invoke("window:get-fullscreen"),
  setFullScreen: (isFullScreen) => ipcRenderer.invoke("window:set-fullscreen", isFullScreen),
  exitApp: () => ipcRenderer.invoke("app:exit"),
  onFullScreenChange: (listener) => {
    const handleChange = (_event, isFullScreen) => listener(isFullScreen);
    ipcRenderer.on("window:fullscreen-changed", handleChange);
    return () => ipcRenderer.removeListener("window:fullscreen-changed", handleChange);
  },
});
