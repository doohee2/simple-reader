export const LOCAL_GEMINI_API_KEY_STORAGE_KEY = "simple-reader-gemini-api-key";
export const LOCAL_GEMINI_API_KEY_ENABLED_STORAGE_KEY = "simple-reader-gemini-api-key-enabled";
export const LOCAL_GEMINI_KEY_CHANGED_EVENT = "local-gemini-key-changed";

export interface LocalGeminiKeyConfig {
  apiKey: string;
  enabled: boolean;
}

export function getLocalGeminiKeyConfig(): LocalGeminiKeyConfig {
  if (typeof window === "undefined") {
    return { apiKey: "", enabled: false };
  }

  try {
    const apiKey = (window.localStorage.getItem(LOCAL_GEMINI_API_KEY_STORAGE_KEY) || "").trim();
    const enabled = window.localStorage.getItem(LOCAL_GEMINI_API_KEY_ENABLED_STORAGE_KEY) === "true";
    return { apiKey, enabled };
  } catch {
    return { apiKey: "", enabled: false };
  }
}

export function saveLocalGeminiKeyConfig(config: LocalGeminiKeyConfig): void {
  if (typeof window === "undefined") return;

  try {
    const trimmedKey = config.apiKey.trim();
    if (trimmedKey) {
      window.localStorage.setItem(LOCAL_GEMINI_API_KEY_STORAGE_KEY, trimmedKey);
    } else {
      window.localStorage.removeItem(LOCAL_GEMINI_API_KEY_STORAGE_KEY);
    }
    window.localStorage.setItem(
      LOCAL_GEMINI_API_KEY_ENABLED_STORAGE_KEY,
      config.enabled ? "true" : "false"
    );
    window.dispatchEvent(new Event(LOCAL_GEMINI_KEY_CHANGED_EVENT));
  } catch (err) {
    console.error("Failed to save local Gemini API key configuration:", err);
  }
}

export function clearLocalGeminiKeyConfig(): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.removeItem(LOCAL_GEMINI_API_KEY_STORAGE_KEY);
    window.localStorage.removeItem(LOCAL_GEMINI_API_KEY_ENABLED_STORAGE_KEY);
    window.dispatchEvent(new Event(LOCAL_GEMINI_KEY_CHANGED_EVENT));
  } catch (err) {
    console.error("Failed to clear local Gemini API key configuration:", err);
  }
}

/**
 * 체크박스가 활성화되어 있고 유효한 개인 키가 저장된 경우에만 키를 반환합니다.
 */
export function getActiveLocalGeminiApiKey(): string | null {
  const { apiKey, enabled } = getLocalGeminiKeyConfig();
  if (!enabled || !apiKey) {
    return null;
  }
  return apiKey;
}
