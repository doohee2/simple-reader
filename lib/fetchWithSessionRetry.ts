import { getSession } from "next-auth/react";
import type { Session } from "next-auth";

let isFatalSessionError = false;
let refreshPromise: Promise<Session | null> | null = null;

export function resetFatalSessionError() {
  isFatalSessionError = false;
}

/**
 * 401 Unauthorized 에러 발생 시 온라인 상태에서만 세션을 1회 갱신(getSession)하고 자동 재시도합니다.
 * 치명적 세션 만료(RefreshAccessTokenError) 시 중복 getSession 호출을 차단하고 인앱 모달 이벤트를 발생시킵니다.
 */
export async function fetchWithSessionRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
  onRetry?: (newSession: Session) => RequestInit
): Promise<Response> {
  let response = await fetch(input, init);

  if (response.status === 401) {
    // 오프라인 상태이거나 이미 치명적 세션 만료로 판정된 경우 추가 getSession 호출 차단
    if ((typeof navigator !== "undefined" && !navigator.onLine) || isFatalSessionError) {
      return response;
    }

    console.warn("401 Unauthorized detected. Attempting to refresh session and retry...");

    if (!refreshPromise) {
      refreshPromise = getSession().finally(() => {
        refreshPromise = null;
      });
    }

    const newSession = await refreshPromise;

    // 치명적 에러(invalid_grant 등)로 인해 갱신이 실패한 경우
    if (!newSession || newSession.error === "RefreshAccessTokenError") {
      console.error("Token refresh failed with fatal error.");
      isFatalSessionError = true;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("session-expired"));
      }
      return response;
    }

    // 호출부에서 Bearer 토큰 교체 등 동적인 init 수정이 필요한 경우 onRetry 사용
    const retryInit = onRetry ? onRetry(newSession) : init;

    // 투명하게 1회 재시도
    response = await fetch(input, retryInit);

    if (response.status === 401) {
      console.error("Retry also failed with 401.");
      isFatalSessionError = true;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("session-expired"));
      }
    }
  }

  return response;
}
