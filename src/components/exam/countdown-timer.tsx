"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Clock } from "lucide-react";
import { cn } from "@/lib/utils/cn";

interface CountdownTimerProps {
  expiresAt: string;
  serverNowIso?: string;
  onExpire: () => void;
  className?: string;
}

export function CountdownTimer({
  expiresAt,
  serverNowIso,
  onExpire,
  className,
}: CountdownTimerProps) {
  const serverOffsetRef = useRef<number>(0);
  const onExpireRef = useRef(onExpire);
  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() => {
    if (!serverNowIso) return 0;
    return Math.max(
      0,
      Math.floor(
        (new Date(expiresAt).getTime() - new Date(serverNowIso).getTime()) / 1000
      )
    );
  });
  const expiredFiredRef = useRef(false);

  useEffect(() => {
    serverOffsetRef.current = serverNowIso
      ? new Date(serverNowIso).getTime() - Date.now()
      : 0;
    expiredFiredRef.current = false;

    const update = () => {
      const serverNow = Date.now() + serverOffsetRef.current;
      const diff = Math.max(
        0,
        Math.floor((new Date(expiresAt).getTime() - serverNow) / 1000)
      );
      setRemainingSeconds(diff);
      if (diff === 0 && !expiredFiredRef.current) {
        expiredFiredRef.current = true;
        onExpireRef.current();
      }
    };

    const initialTimer = setTimeout(update, 0);
    const timer = setInterval(update, 1000);
    const onVisibility = () => {
      if (!document.hidden) update();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", update);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", update);
    };
  }, [expiresAt, serverNowIso]);

  const hrs = Math.floor(remainingSeconds / 3600);
  const mins = Math.floor((remainingSeconds % 3600) / 60);
  const secs = remainingSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");

  const isLow = remainingSeconds > 0 && remainingSeconds <= 300;
  const isCritical = remainingSeconds <= 60;

  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 font-mono text-sm font-bold tabular-nums transition-colors",
        isCritical
          ? "border-destructive/50 bg-destructive/15 text-destructive animate-pulse"
          : isLow
            ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
            : "border-border bg-secondary text-foreground",
        className
      )}
      title="Thời gian đồng bộ từ máy chủ"
    >
      {isCritical ? (
        <AlertTriangle className="h-4 w-4 shrink-0" />
      ) : (
        <Clock className="h-4 w-4 shrink-0" />
      )}
      <span>
        {hrs > 0 ? `${pad(hrs)}:` : ""}
        {pad(mins)}:{pad(secs)}
      </span>
    </div>
  );
}
