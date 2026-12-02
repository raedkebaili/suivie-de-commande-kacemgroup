"use client";
import { startVisiblePolling } from "@/lib/visible-polling";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import type { User } from "./types";
import { apiFetch } from "./api";
import { DEFAULT_SESSION_IDLE_TIMEOUT_MINUTES } from "./session-timeout";

type AuthContextType = {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  login: async () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [idleTimeoutMinutes, setIdleTimeoutMinutes] = useState(DEFAULT_SESSION_IDLE_TIMEOUT_MINUTES);
  const checked = useRef(false);
  const presenceClient = useRef<string | null>(null);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;

    // The HttpOnly cookie is intentionally inaccessible to JavaScript. The
    // server decides whether the current browser session is authenticated.
    apiFetch<{ user: User }>("/api/auth/me")
      .then((data) => setUser(data.user))
      .catch(() => {
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  // Le délai est un paramètre système administré côté serveur. Il est relu
  // périodiquement afin qu'une modification du Super Admin s'applique aussi
  // aux sessions déjà ouvertes.
  useEffect(() => {
    if (!user) {
      setIdleTimeoutMinutes(DEFAULT_SESSION_IDLE_TIMEOUT_MINUTES);
      return;
    }
    let disposed = false;
    const refreshTimeout = async () => {
      try {
        const data = await apiFetch<{ idleTimeoutMinutes: number }>("/api/auth/idle-timeout");
        if (!disposed && Number.isFinite(data.idleTimeoutMinutes) && data.idleTimeoutMinutes > 0) {
          setIdleTimeoutMinutes(data.idleTimeoutMinutes);
        }
      } catch { /* la valeur actuelle reste active si la base est momentanément indisponible */ }
    };
    const stop = startVisiblePolling(refreshTimeout, 60_000);
    return () => { disposed = true; stop(); };
  }, [user]);



  const login = useCallback(async (username: string, password: string) => {
    const data = await apiFetch<{ user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
    setUser(data.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      if (presenceClient.current) {
        // Un signal de présence indisponible ne doit pas bloquer la déconnexion.
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 2000);
        try { await apiFetch("/api/presence", { method: "POST", signal: controller.signal, body: JSON.stringify({ clientId: presenceClient.current, offline: true }) }).catch(() => {}); }
        finally { window.clearTimeout(timeout); }
      }
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    setUser(null);
  }, []);

  useEffect(() => {
    if (!user) return;
    if (!presenceClient.current) {
      // randomUUID exige HTTPS ; getRandomValues fonctionne aussi sur le réseau local HTTP.
      const bytes = window.crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
      const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
      presenceClient.current = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    const heartbeat = () => {
      if (document.visibilityState === "hidden") return;
      void apiFetch("/api/presence", { method: "POST", body: JSON.stringify({ clientId: presenceClient.current }) }).catch(() => {});
    };
    heartbeat();
    const interval = window.setInterval(heartbeat, 60_000);
    document.addEventListener("visibilitychange", heartbeat);
    return () => { window.clearInterval(interval); document.removeEventListener("visibilitychange", heartbeat); };
  }, [user]);

  useEffect(() => {
    if (!user || idleTimeoutMinutes <= 0) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastActivityEvent = 0;
    const timeoutMs = idleTimeoutMinutes * 60_000;
    const scheduleLogout = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void logout(); }, timeoutMs);
    };
    const onActivity = () => {
      const now = Date.now();
      // Les mouvements de souris peuvent être très fréquents : une
      // reprogrammation au maximum par seconde suffit pour rester précis.
      if (now - lastActivityEvent < 1_000) return;
      lastActivityEvent = now;
      scheduleLogout();
    };
    const events: (keyof WindowEventMap)[] = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "pointerdown"];
    events.forEach((event) => window.addEventListener(event, onActivity, { passive: true }));
    scheduleLogout();
    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, onActivity));
    };
  }, [user, idleTimeoutMinutes, logout]);
  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
