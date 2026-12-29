"use client";

import { useEffect, useState } from "react";

let pushToast: ((msg: string) => void) | null = null;

export function toast(msg: string) {
  pushToast?.(msg);
}

export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    pushToast = (m) => {
      setMsg(m);
      window.setTimeout(() => setMsg(null), 2200);
    };
    return () => {
      pushToast = null;
    };
  }, []);
  if (!msg) return null;
  return <div className="toast">{msg}</div>;
}
