/**
 * 콤마(,)로 구분된 서버 환경변수(AI_ALLOWED_EMAILS)를 파싱해
 * 정규화된 소문자 이메일 Set으로 반환합니다.
 */
export function parseAllowedEmails(raw: string | undefined): Set<string> {
  if (!raw) return new Set();

  return new Set(
    raw
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.length > 0)
  );
}

/**
 * 서버 공용 GEMINI_API_KEY 사용 권한이 있는 이메일인지 검증합니다.
 * 환경변수가 비어 있거나 미설정이면 안전하게 거부(fail-closed)합니다.
 */
export function isEmailAllowedForServerAi(
  email: string | null | undefined,
  allowedEmailsEnv: string | undefined = process.env.AI_ALLOWED_EMAILS
): boolean {
  if (!email) return false;
  const allowedEmails = parseAllowedEmails(allowedEmailsEnv);
  if (allowedEmails.size === 0) return false;

  return allowedEmails.has(email.trim().toLowerCase());
}
