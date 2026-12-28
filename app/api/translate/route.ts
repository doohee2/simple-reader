import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { auth } from "@/auth";
import { z } from "zod";
import {
  AI_MODEL_IDS,
  AiModelId,
  DEFAULT_AI_MODEL,
  isFlashAiModel,
  MAX_CUSTOM_PROMPT_LENGTH,
  MAX_PERSONAL_API_KEY_LENGTH,
  MAX_TRANSLATE_TEXT_LENGTH,
  PERSONAL_GEMINI_KEY_HEADER,
} from "@/lib/constants";
import { isEmailAllowedForServerAi } from "@/lib/aiAuth";

const SANITIZED_ERROR_MESSAGE = "요청을 처리할 수 없습니다.";
const PRINTABLE_ASCII_REGEX = /^[\x21-\x7E]+$/;

const TranslateBodySchema = z.object({
  text: z.string().trim().min(1).max(MAX_TRANSLATE_TEXT_LENGTH),
  mode: z.enum(["translate", "summary"]).optional().default("translate"),
  customPrompt: z.string().trim().max(MAX_CUSTOM_PROMPT_LENGTH).optional().default(""),
  model: z.enum(AI_MODEL_IDS).optional().default(DEFAULT_AI_MODEL),
});

function getThinkingLevel(model: AiModelId, mode: "translate" | "summary"): ThinkingLevel | undefined {
  if (mode !== "translate") return undefined;
  switch (model) {
    case "gemini-3.5-flash-lite":
      return ThinkingLevel.MINIMAL;
    case "gemini-3.8-flash":
    case "gemini-4-hydrogen":
      return ThinkingLevel.LOW;
    case "gemini-4-neon":
    default:
      return undefined;
  }
}

export async function POST(request: NextRequest) {
  let isUsingPersonalKey = false;

  try {
    const personalApiKey = request.headers.get(PERSONAL_GEMINI_KEY_HEADER)?.trim() || "";
    isUsingPersonalKey = personalApiKey.length > 0;

    let effectiveApiKey = "";

    if (isUsingPersonalKey) {
      if (
        personalApiKey.length > MAX_PERSONAL_API_KEY_LENGTH ||
        !PRINTABLE_ASCII_REGEX.test(personalApiKey)
      ) {
        return NextResponse.json(
          { error: "개인 API 키 형식이 올바르지 않습니다." },
          { status: 400 }
        );
      }
      effectiveApiKey = personalApiKey;
    } else {
      const session = await auth();
      if (!session || !session.user) {
        return NextResponse.json(
          { error: "로그인이 필요하거나 '내 서재'에서 개인 Gemini API 키를 설정해 주세요." },
          { status: 401 }
        );
      }

      if (!isEmailAllowedForServerAi(session.user.email)) {
        return NextResponse.json(
          {
            error:
              "서버 공용 AI 사용 권한이 없는 계정입니다. '내 서재'에서 개인 Gemini API 키를 등록해 사용해 주세요.",
          },
          { status: 403 }
        );
      }

      const serverApiKey = process.env.GEMINI_API_KEY;
      if (!serverApiKey) {
        console.error("Server Error: GEMINI_API_KEY is not configured.");
        return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 500 });
      }
      effectiveApiKey = serverApiKey;
    }

    const rawBody = await request.json().catch(() => null);
    const parsedBody = TranslateBodySchema.safeParse(rawBody);

    if (!parsedBody.success) {
      const hasLengthError = parsedBody.error.issues.some(
        (issue) => issue.code === "too_big" && (issue.path[0] === "text" || issue.path[0] === "customPrompt")
      );
      return NextResponse.json(
        {
          error: hasLengthError
            ? `입력 길이가 허용 한도를 초과했습니다. (텍스트 최대 ${MAX_TRANSLATE_TEXT_LENGTH.toLocaleString()}자, 추가 요청 최대 ${MAX_CUSTOM_PROMPT_LENGTH.toLocaleString()}자)`
            : SANITIZED_ERROR_MESSAGE,
        },
        { status: 400 }
      );
    }

    const { text, mode, customPrompt, model } = parsedBody.data;

    // 개인 키 미사용 시 서버 공용 키는 항상 Flash 모델만 허용
    if (!isUsingPersonalKey && !isFlashAiModel(model)) {
      return NextResponse.json(
        { error: "개인 API 키 없이 사용할 때는 Flash 모델만 이용할 수 있습니다." },
        { status: 403 }
      );
    }

    const ai = new GoogleGenAI({ apiKey: effectiveApiKey });
    let prompt =
      mode === "summary"
        ? `다음 텍스트의 핵심 내용을 한국어로 간결하게 요약해 주세요.\n\n[텍스트]\n${text}`
        : `다음 텍스트를 자연스럽고 매끄러운 한국어로 번역해 주세요.\n\n[텍스트]\n${text}`;

    if (customPrompt) {
      prompt += `\n\n[추가 요청사항(사용자 지시)]\n${customPrompt}\n(위 요청사항을 최우선으로 반영하여 결과물만 깔끔하게 출력해 주세요.)`;
    }

    // 클라이언트에서 선택한 모델 사용 (화이트리스트 검증됨) 및 번역 모드 경량 추론 적용
    const thinkingLevel = getThinkingLevel(model, mode);
    const stream = await ai.models.generateContentStream({
      model,
      contents: prompt,
      ...(thinkingLevel ? { config: { thinkingConfig: { thinkingLevel } } } : {}),
    });

    const encoder = new TextEncoder();

    const readableStream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of stream) {
            if (chunk.text) {
              controller.enqueue(encoder.encode(chunk.text));
            }
          }
          controller.close();
        } catch (err: unknown) {
          console.error("Stream error:", err instanceof Error ? err.name : "UnknownError");
          controller.error(err);
        }
      },
    });

    return new Response(readableStream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Transfer-Encoding": "chunked",
        "Cache-Control": "no-store",
      },
    });
  } catch (error: unknown) {
    if (isUsingPersonalKey) {
      // 개인 API 키 값은 절대 로그에 남기지 않으며, 401을 반환해 Google 세션 만료 모달이 오작동하지 않도록 502 반환
      console.error(
        "Translation API Error (Personal Key):",
        error instanceof Error ? error.name : "UnknownError"
      );
      return NextResponse.json(
        { error: "개인 API 키로 AI 호출에 실패했습니다. 키 유효성과 할당량을 확인해 주세요." },
        { status: 502 }
      );
    }

    console.error("Translation API Error:", error);
    return NextResponse.json({ error: SANITIZED_ERROR_MESSAGE }, { status: 500 });
  }
}
