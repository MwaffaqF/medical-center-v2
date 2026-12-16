"use client";

import { BellRing, Volume2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { pushKeyAction, pushStatusAction, subscribePushAction, unsubscribePushAction } from "@/app/(staff)/d/(app)/notifications/actions";
import { chimeEnabled, playChime, setChimeEnabled } from "@/components/notifications/chime";
import { Button } from "@/components/ui/button";

type PushState = "loading" | "unsupported" | "denied" | "off" | "on";

/** The browser wants the key as bytes. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function pushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register("/sw.js");
  return navigator.serviceWorker.ready;
}

/** Per-device switches on the Notifications page: the chime, and web push for this browser. */
export function DeviceSettings() {
  const t = useTranslations("notifications.device");
  const [chime, setChime] = useState(true);
  const [push, setPush] = useState<PushState>("loading");
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    let alive = true;
    const check = async (): Promise<PushState> => {
      if (!pushSupported()) return "unsupported";
      if (Notification.permission === "denied") return "denied";
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      return sub && (await pushStatusAction(sub.endpoint)) ? "on" : "off";
    };
    void check()
      .catch(() => "off" as const)
      .then((state) => {
        if (!alive) return;
        setChime(chimeEnabled());
        setPush(state);
      });
    return () => {
      alive = false;
    };
  }, []);

  const toggleChime = () => {
    const next = !chime;
    setChime(next);
    setChimeEnabled(next);
    if (next) playChime();
  };

  const turnOn = () =>
    start(async () => {
      setFailed(false);
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setPush(permission === "denied" ? "denied" : "off");
          return;
        }
        const reg = await registration();
        const key = await pushKeyAction();
        const existing = await reg.pushManager.getSubscription();
        const sub = existing ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
        const result = await subscribePushAction(sub.toJSON());
        if (result?.error) throw new Error(result.error);
        setPush("on");
      } catch {
        setFailed(true);
      }
    });

  const turnOff = () =>
    start(async () => {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await unsubscribePushAction(sub.endpoint);
        await sub.unsubscribe().catch(() => false);
      }
      setPush("off");
    });

  return (
    <section aria-labelledby="device-title" className="flex flex-col gap-4 rounded-3xl border bg-card p-5 sm:p-7" data-testid="device-settings">
      <h2 id="device-title" className="text-lg font-light">
        {t("title")}
      </h2>
      <div className="flex items-start gap-3">
        <Volume2 aria-hidden className="mt-1 size-5 shrink-0 text-muted-foreground" />
        <label className="flex flex-1 cursor-pointer items-start justify-between gap-4">
          <span className="flex flex-col gap-0.5">
            <span>{t("chime")}</span>
            <span className="text-sm text-muted-foreground">{t("chimeHelp")}</span>
          </span>
          <input type="checkbox" role="switch" checked={chime} onChange={toggleChime} className="mt-1 size-5 accent-[var(--band)]" data-testid="chime-switch" />
        </label>
      </div>
      <div className="flex items-start gap-3 border-t pt-4">
        <BellRing aria-hidden className="mt-1 size-5 shrink-0 text-muted-foreground" />
        <div className="flex flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <span className="flex flex-col gap-0.5">
              <span>{t("push")}</span>
              <span className="text-sm text-muted-foreground">{push === "on" ? t("on") : t("pushHelp")}</span>
            </span>
            {push === "on" ? (
              <Button variant="outline" onClick={turnOff} disabled={pending} data-testid="push-off">
                {t("disable")}
              </Button>
            ) : push === "off" ? (
              <Button onClick={turnOn} disabled={pending} data-testid="push-on">
                {t("enable")}
              </Button>
            ) : null}
          </div>
          {push === "unsupported" ? <p className="text-sm text-muted-foreground" data-testid="push-unsupported">{t("unsupported")}</p> : null}
          {push === "denied" ? <p className="text-sm text-muted-foreground">{t("denied")}</p> : null}
          {failed ? (
            <p role="alert" className="text-sm text-destructive">
              {t("failed")}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
