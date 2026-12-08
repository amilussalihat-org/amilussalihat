import { toAsciiDigits, localizeDigits } from "./digits";

export { toAsciiDigits, localizeDigits };

interface AutoTranslateModule {
  instantTranslateBnToEn: (input: string) => string;
  instantTranslateHtmlToEn: (html: string) => string;
  translateSurahNameBnToEn: (surahNumber: number, nameBn: string) => string;
}

let loadedModule: AutoTranslateModule | null = null;
let inFlightPromise: Promise<AutoTranslateModule> | null = null;
const listeners = new Set<() => void>();

export function isAutoTranslatorLoaded(): boolean {
  return loadedModule !== null;
}

export function subscribeAutoTranslator(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function preloadAutoTranslator(): Promise<void> {
  if (loadedModule) return Promise.resolve();
  if (!inFlightPromise) {
    inFlightPromise = import("./auto-translate").then((mod) => {
      const resolved: AutoTranslateModule = {
        instantTranslateBnToEn: mod.instantTranslateBnToEn,
        instantTranslateHtmlToEn: mod.instantTranslateHtmlToEn,
        translateSurahNameBnToEn: mod.translateSurahNameBnToEn,
      };
      loadedModule = resolved;
      for (const cb of listeners) {
        try {
          cb();
        } catch {
          // Ignore listener error
        }
      }
      return resolved;
    });
  }
  return inFlightPromise.then(() => undefined);
}

/**
 * Translates Bengali database text using the lazy-loaded dictionary chunk if available,
 * avoiding a 144 KB bundle penalty on default Bengali page loads.
 */
export function instantTranslateBnToEnCached(input: string): string {
  if (!input) return input;
  if (loadedModule) {
    return loadedModule.instantTranslateBnToEn(input);
  }
  return toAsciiDigits(input);
}

export function translateSurahNameBnToEnCached(surahNumber: number, nameBn = ""): string {
  if (loadedModule) {
    return loadedModule.translateSurahNameBnToEn(surahNumber, nameBn);
  }
  return nameBn ? toAsciiDigits(nameBn) : `Surah ${surahNumber}`;
}
