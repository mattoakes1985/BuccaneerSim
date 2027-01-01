// Session storage keeps this tab's markers across reloads and separates independent tabs.
const ACTIVE = "buccaneer-ios-active";
const INTERRUPTED = "buccaneer-ios-interrupted";

export function isIosDevice(device: Pick<Navigator, "userAgent" | "maxTouchPoints">): boolean {
  // iPadOS can identify itself as a desktop Mac.
  return /iPhone|iPad|iPod/.test(device.userAgent)
    || (/Macintosh/.test(device.userAgent) && device.maxTouchPoints > 1);
}

export function lastIosInterruption(storage: Storage): string | null {
  return storage.getItem(ACTIVE) ?? storage.getItem(INTERRUPTED);
}

export function beginIosSession(page: Window): (stage: string) => void {
  let leaving = false;
  const mark = (stage: string): void => {
    if (leaving) return;
    try {
      page.sessionStorage.setItem(ACTIVE, JSON.stringify({ stage, at: new Date().toISOString() }));
    } catch {
      // Storage can be unavailable. Diagnostics must never prevent startup.
    }
  };
  try {
    const previous = page.sessionStorage.getItem(ACTIVE);
    if (previous) {
      page.sessionStorage.setItem(INTERRUPTED, previous);
      console.warn("Previous iOS session ended unexpectedly. Last recorded stage:", previous);
    }
  } catch {
    // The simulator can run without diagnostics.
  }
  let stage = "loading flight code";
  page.addEventListener("pagehide", () => {
    leaving = true;
    try {
      page.sessionStorage.removeItem(ACTIVE);
    } catch {
      // Storage can be unavailable.
    }
  });
  page.addEventListener("pageshow", event => {
    if (event.persisted) {
      leaving = false;
      mark(stage);
    }
  });
  mark(stage);
  return next => {
    stage = next;
    mark(stage);
  };
}
