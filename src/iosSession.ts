// Session storage keeps this tab's markers across reloads and separates independent tabs.
const ACTIVE = "buccaneer-ios-active";
export const INTERRUPTED_IOS_SESSION = "buccaneer-ios-interrupted";

export function beginIosSession(page: Window): (stage: string) => void {
  const mark = (stage: string): void => {
    try {
      page.sessionStorage.setItem(ACTIVE, JSON.stringify({ stage, at: new Date().toISOString() }));
    } catch {
      // Storage can be unavailable. Diagnostics must never prevent startup.
    }
  };
  try {
    const previous = page.sessionStorage.getItem(ACTIVE);
    if (previous) {
      page.sessionStorage.setItem(INTERRUPTED_IOS_SESSION, previous);
      console.warn("Previous iOS session ended unexpectedly. Last recorded stage:", previous);
    }
  } catch {
    // The simulator can run without diagnostics.
  }
  let stage = "initialising renderer";
  page.addEventListener("pagehide", () => {
    try {
      page.sessionStorage.removeItem(ACTIVE);
    } catch {
      // Storage can be unavailable.
    }
  });
  page.addEventListener("pageshow", event => {
    if (event.persisted) mark(stage);
  });
  mark(stage);
  return next => {
    stage = next;
    mark(stage);
  };
}
