(() => {
  const config = window.SceneStudyOffline;
  const button = document.getElementById("downloadOffline");
  const status = document.getElementById("offlineStatus");
  const badge = document.getElementById("offlineBadge");
  const updateButton = document.getElementById("applyAppUpdate");
  const audioURLs = [...new Set(Object.values(window.SCENESTUDY_AUDIO_VOICES.andrew.clips))];
  let registration;
  let downloading = false;

  async function checkDownload() {
    const cache = await caches.open(config.audioCache);
    const keys = new Set((await cache.keys()).map(key => key.url));
    const count = audioURLs.filter(path => keys.has(new URL(path, location.href).href)).length;
    const ready = count === audioURLs.length;
    badge.textContent = ready ? "离线包已就绪 ✓" : count ? `已下载 ${count}/${audioURLs.length}` : "尚未下载";
    if (!downloading) {
      button.textContent = ready ? "检查并补全离线包" : "下载离线学习包";
      status.textContent = ready
        ? "全部卡片和 Andrew 男声已保存在这台设备。可开启飞行模式试用；学习进度也保存在本机。"
        : "请保持此页面打开直到下载完成。学习进度保存在这台设备上。";
    }
  }

  if (!("serviceWorker" in navigator) || !window.isSecureContext || location.protocol === "file:") {
    button.disabled = true;
    status.textContent = "离线安装需要打开手机版 HTTPS 网址；本地文件仍可在电脑使用。";
    return;
  }

  function offerUpdate() {
    if (!registration.waiting || !navigator.serviceWorker.controller) return;
    updateButton.hidden = false;
    updateButton.textContent = "有新版本 · 点击更新";
    badge.textContent = "有新版本";
  }
  let applyingUpdate = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (applyingUpdate) location.reload();
  });
  updateButton.addEventListener("click", () => {
    applyingUpdate = true;
    registration.waiting?.postMessage({ type:"ACTIVATE_UPDATE" });
  });
  const ready = navigator.serviceWorker.register("./sw.js", {updateViaCache:"none"}).then(async value => {
    registration = value;
    offerUpdate();
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed") offerUpdate();
      });
    });
    await navigator.serviceWorker.ready;
    await checkDownload();
  });
  ready.catch(() => {
    status.textContent = "离线功能未能启动。请联网重新打开；若仍失败，请检查 Safari 的网站存储设置。";
    button.disabled = true;
  });

  button.addEventListener("click", async () => {
    if (downloading) return;
    downloading = true;
    button.disabled = true;
    try {
      await ready;
      const cache = await caches.open(config.audioCache);
      let completed = 0;
      let next = 0;
      let failed = false;
      async function downloadWorker() {
        while (next < audioURLs.length && !failed) {
          const path = audioURLs[next++];
          try {
            const url = new URL(path, location.href).href;
            if (!await cache.match(url)) {
              const response = await fetch(url, {credentials:"same-origin"});
              const type = response.headers.get("content-type") || "";
              if (!response.ok || response.redirected || !(type.startsWith("audio/") || type.includes("octet-stream"))) throw new Error("download failed");
              await cache.put(url, response);
            }
            completed++;
            button.textContent = `正在下载 ${completed}/${audioURLs.length}`;
            status.textContent = "请保持 App 打开，下载完成后即可离线使用 Andrew 男声。";
          } catch(error) { failed = true; throw error; }
        }
      }
      const downloads = await Promise.allSettled(Array.from({length:4}, downloadWorker));
      if (downloads.some(result => result.status === 'rejected')) throw new Error('download failed');
      if (navigator.storage?.persist) await navigator.storage.persist().catch(() => false);
      downloading = false;
      await checkDownload();
    } catch (_) {
      downloading = false;
      status.textContent = "下载中断，已下载的内容会保留。请联网后再点一次，继续下载。";
      button.textContent = "继续下载";
    } finally {
      button.disabled = false;
    }
  });
  window.addEventListener("online", () => { if (!downloading) checkDownload().catch(() => {}); });
  if (navigator.standalone || matchMedia("(display-mode: standalone)").matches) {
    document.getElementById("installHint").textContent = "已在 App 模式打开。请在这里下载离线包，完成后即可断网学习。";
  }
})();
