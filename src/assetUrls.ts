/** Public folders uploaded by the R2 release workflow. */
export const RELEASE_FOLDERS = ["cockpit", "models", "sound", "terrain", "terrain-glens"] as const;

declare const __ASSET_RELEASE_URL__: string;
const releaseUrl = typeof __ASSET_RELEASE_URL__ === "undefined" ? "" : __ASSET_RELEASE_URL__;

export function assetUrls(path: string, release = releaseUrl): readonly [string, string?] {
  const segments = path.split("/");
  const folder = RELEASE_FOLDERS.find(name => name === segments[1]);
  if (!release || !folder || segments[0] !== "" || segments.length < 3 ||
      segments.slice(2).some(part => !part || part === "." || part === ".." || /[%\\?#]/.test(part))) {
    return [path];
  }
  return [release.replace(/\/+$/, "") + path, path];
}

/** Retry the entire load so network, decoding and renderer errors can use the local copy. */
export async function loadAsset<T>(path: string, load: (url: string) => Promise<T>, release = releaseUrl): Promise<T> {
  const [primary, fallback] = assetUrls(path, release);
  try {
    return await load(primary);
  } catch (error) {
    if (!fallback) throw error;
    return load(fallback);
  }
}

export function fetchAsset<T>(path: string, read: (response: Response) => Promise<T>): Promise<T> {
  return loadAsset(path, async url => {
    const options = url === path ? undefined : { signal: AbortSignal.timeout(8_000) };
    const response = await fetch(url, options);
    if (!response.ok || response.headers.get("content-type")?.includes("text/html")) {
      throw new Error(`Asset request failed: ${url} (${response.status})`);
    }
    return read(response);
  });
}
