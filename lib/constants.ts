export const APP_INFO = {
  DESCRIPTION: "Simple Reader 앱은 구글 드라이브에 저장된 pdf 파일을 읽고, 책갈피와 메모를 동기화해서 관리하는 반응형 PWA 웹 앱 리더기입니다. 현재는 등록된 구글 계정만 동기화 기능을 사용할 수 있습니다.",
  VERSION: "v2.6.12.28 by doohee2"
};

export const EMPTY_STATE_MESSAGE = "'내 서재' 또는 '드라이브 파일 열기'를 통해 PDF를 선택해 주세요.";

export const AI_MODELS = [
  { id: "gemini-3.5-flash-lite", label: "빠름 (3.5 Flash-Lite)" },
  { id: "gemini-3.8-flash", label: "균형 (3.8 Flash)" },
  { id: "gemini-4-hydrogen", label: "고품질 (4 Hydrogen)" },
  { id: "gemini-4-neon", label: "정밀 (4 Neon)" },
] as const;

export type AiModelId = (typeof AI_MODELS)[number]["id"];

export const AI_MODEL_IDS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-4-hydrogen",
  "gemini-4-neon",
] as const satisfies readonly [AiModelId, ...AiModelId[]];

export const FLASH_AI_MODEL_IDS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
] as const satisfies readonly [AiModelId, ...AiModelId[]];

export type FlashAiModelId = (typeof FLASH_AI_MODEL_IDS)[number];

export const DEFAULT_AI_MODEL: AiModelId = "gemini-3.5-flash-lite";
export const DEFAULT_CUSTOM_PROMPT = "설명 없이 번역한 결과만";

export const MAX_TRANSLATE_TEXT_LENGTH = 5000;
export const MAX_CUSTOM_PROMPT_LENGTH = 500;
export const MAX_PERSONAL_API_KEY_LENGTH = 256;
export const PERSONAL_GEMINI_KEY_HEADER = "x-gemini-api-key";

export function isValidAiModel(model: unknown): model is AiModelId {
  return typeof model === "string" && (AI_MODEL_IDS as readonly string[]).includes(model);
}

export function isFlashAiModel(model: unknown): model is FlashAiModelId {
  return typeof model === "string" && (FLASH_AI_MODEL_IDS as readonly string[]).includes(model);
}
