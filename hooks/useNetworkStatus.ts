"use client";

import { useState, useEffect, useCallback, useRef } from "react";

/**
 * 브라우저의 online/offline 상태 및 하이브리드 능동 회선 판독기 훅.
 * 
 * 1) 마운트 시 `navigator.onLine`을 0초 컷 동기 심검(Zero-Latency).
 * 2) 가짜 온라인 신호나 서비스 워커 200 위조 캐시 충돌 방지를 위해
 *    `/manifest.json?_t=${Date.now()}`로 HEAD 요청(cache: "no-store", 타임아웃 1.2초) 능동 핑 수행.
 * 3) 화면 활성화(document.hidden === false) 시 온라인 15초 / 오프라인 5초 주기 및 onfocus/ononline 이벤트에 바인딩.
 * 4) `checkNetworkStatus({ force: true })`를 통한 수동 강제 점검 지원.
 */
export function useNetworkStatus() {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [isChecking, setIsChecking] = useState(false);
  const isCheckingRef = useRef(false);
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;

  const checkNetworkStatus = useCallback(
    async (options?: { force?: boolean }): Promise<boolean> => {
      if (isCheckingRef.current) {
        return isOnlineRef.current;
      }

      if (!options?.force && typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOnline(false);
        return false;
      }

      isCheckingRef.current = true;
      setIsChecking(true);

      try {
        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), 1200); // 최대 1.2초 타임아웃

        // 서비스 워커 위조 응답 및 브라우저 캐시 방지를 위해 no-store 적용
        const response = await fetch(`/manifest.json?_t=${Date.now()}`, {
          method: "HEAD",
          cache: "no-store",
          signal: controller.signal,
        });

        clearTimeout(id);
        const online = response.ok;
        setIsOnline(online);
        return online;
      } catch {
        // 타임아웃 또는 회선 단절 발생 시 진짜 오프라인으로 판독
        setIsOnline(false);
        return false;
      } finally {
        isCheckingRef.current = false;
        setIsChecking(false);
      }
    },
    []
  );

  // 마운트 초기 검증 및 브라우저 네트워크/포커스 이벤트 바인딩
  useEffect(() => {
    const initialTimer = setTimeout(() => {
      void checkNetworkStatus();
    }, 0);

    const handleOnline = () => {
      void checkNetworkStatus();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleFocus = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        void checkNetworkStatus();
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("focus", handleFocus);

    return () => {
      clearTimeout(initialTimer);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("focus", handleFocus);
    };
  }, [checkNetworkStatus]);

  // 상태별 동적 폴링 주기: 온라인 15초 / 오프라인 5초 (화면 활성화 시)
  useEffect(() => {
    const intervalMs = isOnline ? 15000 : 5000;
    const intervalId = setInterval(() => {
      if (typeof document !== "undefined" && !document.hidden) {
        void checkNetworkStatus();
      }
    }, intervalMs);

    return () => clearInterval(intervalId);
  }, [isOnline, checkNetworkStatus]);

  return { isOnline, isChecking, checkNetworkStatus };
}
