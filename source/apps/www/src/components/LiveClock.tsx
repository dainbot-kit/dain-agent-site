import { useEffect, useState } from "react";

type Live = { perth: string; uptimeSeconds: number; liveRequests: number };

function formatUptime(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return h > 0 ? `${h}h ${m}m` : m > 0 ? `${m}m ${s}s` : `${s}s`;
}

/** A live field fed by GET /api/live on the box; falls back to the browser's own clock. */
export function LiveClock() {
  const [live, setLive] = useState<Live | null>(null);
  const [browserTime, setBrowserTime] = useState("");

  useEffect(() => {
    let stopped = false;
    const tickBrowser = () => setBrowserTime(new Date().toLocaleTimeString());
    tickBrowser();
    const clock = window.setInterval(tickBrowser, 1000);
    async function poll() {
      if (import.meta.env.PUBLIC_SITE_MODE === "public") {
        return;
      }
      try {
        const response = await fetch("/api/live", { cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        const data = (await response.json()) as Live;
        if (!stopped) setLive(data);
      } catch {
        if (!stopped) setLive(null);
      }
    }
    void poll();
    const timer = window.setInterval(poll, 3000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.clearInterval(clock);
    };
  }, []);

  return (
    <div className="live-field" data-testid="live-field" data-source={live ? "box" : "browser"}>
      <span className={`live-field__dot${live ? " is-live" : ""}`} />
      {live ? (
        <span>
          Live from the box · Perth <b data-testid="live-time">{live.perth}</b> · up{" "}
          {formatUptime(live.uptimeSeconds)} · {live.liveRequests} checks
        </span>
      ) : (
        <span>
          Your time <b data-testid="live-time">{browserTime}</b> · browser clock
        </span>
      )}
    </div>
  );
}
