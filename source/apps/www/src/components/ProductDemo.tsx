import type { CSSProperties, ReactNode, PointerEvent as ReactPointerEvent } from "react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { DemoBot, DemoMessage, DemoRoutine, DemoRoutineRun, DemoScreen } from "../demo";
import type { DemoMessages, DemoTextKey, DemoValues } from "../i18n/demo-text";
import { fillDemoText, lookupDemoText } from "../i18n/demo-text";
import { LandingBotAvatar } from "./LandingBotAvatar";
import type { DemoTrigger } from "./product-demo-when";
import {
  defaultTrigger,
  describeTrigger,
  displayRoutineWhen,
  parseWhen,
  resolveRoutineWhen,
} from "./product-demo-when";

export type DemoTranslator = (source: DemoTextKey, values?: DemoValues) => string;
type DemoLookup = (source: string, values?: DemoValues) => string;

const BOT_COLORS = ["#14B8A6", "#F59E0B", "#6366F1", "#A855F7", "#2A92FE", "#FF3E51", "#22C55E", "#EC4899"];
const FREQS: readonly DemoTextKey[] = [
  "Every hour",
  "Every day",
  "Weekdays",
  "Every week",
  "Every month",
  "Interval",
  "Advanced",
];
const UNITS: readonly DemoTextKey[] = ["minutes", "hours", "days"];
const NUMBERS = [1, 2, 3, 5, 10, 15, 30, 45];
const TIMES: readonly DemoTextKey[] = [
  "6:00 AM",
  "7:00 AM",
  "8:00 AM",
  "9:00 AM",
  "12:00 PM",
  "3:00 PM",
  "6:00 PM",
  "9:00 PM",
];

const ONBOARD: readonly {
  q: DemoTextKey;
  sub: DemoTextKey;
  opts: readonly DemoTextKey[];
  ack: DemoTextKey;
}[] = [
  {
    q: "What do you mainly want me helping with?",
    sub: "Pick whatever’s closest, or type your own.",
    opts: [
      "Inbox & email",
      "Slack & messages",
      "Coding & repos",
      "Research & writing",
      "A bit of everything",
    ],
    ack: "{answer} is a sweet spot for me.",
  },
  {
    q: "How do you want me to write?",
    sub: "I’ll match this unless you say otherwise on a specific piece.",
    opts: [
      "Clear and tight",
      "Warm and conversational",
      "Polished / formal",
      "Match whatever I draft",
    ],
    ack: "Got it. {answer} it is.",
  },
  {
    q: "Where does most of that work live?",
    sub: "So I know where to pull from and drop drafts.",
    opts: ["Google Docs", "Notion", "Just chat / paste here", "A mix"],
    ack: "Noted. I’ll pull from {answer} and leave drafts there too.",
  },
];

type ExtraMessages = Record<string, DemoMessage[]>;
type PanelMode = "computer" | "settings" | "routine";
type LiveBot = DemoBot & {
  title: string;
  description: string;
  onboarding: boolean;
  answers: string[];
};
type Trigger = DemoTrigger;
type RoutineDraft = {
  index: number | null;
  name: string;
  instruction: string;
  active: boolean;
  triggers: Trigger[];
  runs: DemoRoutineRun[];
  /** Original English `when` from the bot; kept when triggers are unchanged. */
  sourceWhen?: string;
};

function cloneBots(source: DemoBot[]): LiveBot[] {
  return source.map((bot) => ({
    ...bot,
    routines: bot.routines.map((routine) => ({
      ...routine,
      runs: routine.runs?.map((run) => ({ ...run })),
    })),
    title: "",
    description: "",
    onboarding: false,
    answers: [],
  }));
}

function displayedWhen(when: string, lookup: DemoLookup): string {
  return displayRoutineWhen(when, lookup);
}

function previewForBot(bot: LiveBot, extra: ExtraMessages) {
  const last = extra[bot.id]?.at(-1);
  if (last && "text" in last) {
    return last.text;
  }
  if (bot.onboarding && bot.answers.length > 0) {
    return bot.answers.at(-1) ?? bot.preview;
  }
  return bot.preview;
}

type DeskWindowId = "list" | "app";
type DeskPoint = { x: number; y: number };
/** Window positions in percent of the desktop, plus stacking order (last is on top). */
export type Desk = { pos: Record<DeskWindowId, DeskPoint>; order: DeskWindowId[] };

export const DEFAULT_DESK: Desk = {
  pos: { list: { x: 8, y: 9 }, app: { x: 40, y: 20 } },
  order: ["list", "app"],
};
const DESK_SIZE: Record<DeskWindowId, { w: number; h: number }> = {
  list: { w: 50, h: 64 },
  app: { w: 48, h: 60 },
};
const LIST_ROWS = [62, 48, 70, 54, 66, 44, 58];

function raise(desk: Desk, id: DeskWindowId): Desk {
  return { ...desk, order: [...desk.order.filter((item) => item !== id), id] };
}

/** Apps the drawn Mac can open from a spoken request (see VoiceMac). */
export type MacApp = "mail" | "calendar" | "payment" | "browser" | "files" | "notes" | "phone" | "messages";

type MacDockItem = { id: DeskWindowId | MacApp; label: string; bg: string; icon: ReactNode };

const MAC_APP_LABEL: Record<MacApp, string> = {
  mail: "Mail",
  calendar: "Calendar",
  payment: "Checkout",
  browser: "Safari",
  files: "Finder",
  notes: "Notes",
  phone: "Phone",
  messages: "Messages",
};

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8 } as const;
const MAC_DOCK: MacDockItem[] = [
  {
    id: "list",
    label: "Finder",
    bg: "linear-gradient(180deg,#6ec6ff 0%,#1e7bea 100%)",
    icon: (
      <svg viewBox="0 0 24 24" {...stroke}>
        <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
        <path d="M12 3.5v17M8 9v1.5M16 9v1.5M8 15.5c2.3 1.6 5.7 1.6 8 0" />
      </svg>
    ),
  },
  {
    id: "app",
    label: "Safari",
    bg: "linear-gradient(180deg,#5cb8ff 0%,#1f6fe0 100%)",
    icon: (
      <svg viewBox="0 0 24 24" {...stroke}>
        <circle cx="12" cy="12" r="8.5" />
        <path d="m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8z" fill="currentColor" />
      </svg>
    ),
  },
  {
    id: "mail",
    label: "Mail",
    bg: "linear-gradient(180deg,#7cc4ff 0%,#2f7cf6 100%)",
    icon: (
      <svg viewBox="0 0 24 24" {...stroke}>
        <rect x="3.5" y="6" width="17" height="12" rx="2" />
        <path d="m4 7 8 6 8-6" />
      </svg>
    ),
  },
  {
    id: "calendar",
    label: "Calendar",
    bg: "linear-gradient(180deg,#ffffff 0%,#e8e8ec 100%)",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="#e5483b" strokeWidth="1.8">
        <rect x="4" y="5" width="16" height="15" rx="2.5" />
        <path d="M4 9.5h16M8.5 3.5v3M15.5 3.5v3" />
        <text x="12" y="17.6" fontSize="7" textAnchor="middle" fill="#222" stroke="none">
          8
        </text>
      </svg>
    ),
  },
  {
    id: "notes",
    label: "Notes",
    bg: "linear-gradient(180deg,#ffe27a 0%,#f5c400 100%)",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="#5b4700" strokeWidth="1.8">
        <path d="M7 8h10M7 12h10M7 16h6" />
      </svg>
    ),
  },
  {
    id: "messages",
    label: "Messages",
    bg: "linear-gradient(180deg,#7be27a 0%,#1fb83a 100%)",
    icon: (
      <svg viewBox="0 0 24 24" {...stroke}>
        <path d="M4 11c0-3.9 3.6-6.5 8-6.5s8 2.6 8 6.5-3.6 6.5-8 6.5c-1 0-2-.1-2.9-.4L5 19l1.2-3.4C4.8 14.4 4 12.8 4 11z" />
      </svg>
    ),
  },
  {
    id: "phone",
    label: "Phone",
    bg: "linear-gradient(180deg,#6fe08a 0%,#22a447 100%)",
    icon: (
      <svg viewBox="0 0 24 24" {...stroke}>
        <path d="M6.5 4h3l1.5 4-2 1.3a10 10 0 0 0 5.7 5.7L16 13l4 1.5v3a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 6a2 2 0 0 1 2-2z" />
      </svg>
    ),
  },
  {
    id: "payment",
    label: "Checkout",
    bg: "linear-gradient(180deg,#a78bfa 0%,#6d28d9 100%)",
    icon: (
      <svg viewBox="0 0 24 24" {...stroke}>
        <rect x="3.5" y="6" width="17" height="12" rx="2" />
        <path d="M3.5 10h17M7 14.5h4" />
      </svg>
    ),
  },
];

/** Dock geometry in percent of the desktop (16:10, sized in cqw). */
const DOCK_ICON = 5.4;
const DOCK_GAP = 1;
const DOCK_PAD = 0.9;
function dockIconCenter(index: number): DeskPoint {
  const width = MAC_DOCK.length * DOCK_ICON + (MAC_DOCK.length - 1) * DOCK_GAP + DOCK_PAD * 2;
  const left = 50 - width / 2;
  // 1cqw is 1.6% of the height on a 16:10 desktop.
  return { x: left + DOCK_PAD + index * (DOCK_ICON + DOCK_GAP) + DOCK_ICON / 2, y: 100 - (1.6 + DOCK_PAD + DOCK_ICON / 2) * 1.6 };
}
function dockIndex(id: MacDockItem["id"]): number {
  return Math.max(0, MAC_DOCK.findIndex((item) => item.id === id));
}
const VOICE_WINDOW = { x: 22, y: 12, w: 56, h: 62 };

function useMenuClock() {
  const [clock, setClock] = useState("");
  useEffect(() => {
    const tick = () =>
      setClock(
        new Date().toLocaleString(undefined, {
          weekday: "short",
          hour: "numeric",
          minute: "2-digit",
        }),
      );
    tick();
    const timer = window.setInterval(tick, 15_000);
    return () => window.clearInterval(timer);
  }, []);
  return clock;
}

function VoiceWindowBody({ app, detail }: { app: MacApp; detail?: string }) {
  if (app === "mail") {
    return (
      <div className="mac-app mac-app--mail">
        <div className="mac-app__side">
          <b>Inbox</b>
          <span>Flagged</span>
          <span>Sent</span>
        </div>
        <div className="mac-app__list">
          {["Swan River Plumbing · Quote for Thursday", "Calendly · New booking: 10:30 AM", "Stripe · Payout sent $1,240.00", "Retell · 3 calls answered overnight"].map(
            (row, index) => (
              <div key={row} className={index === 0 ? "is-selected" : undefined}>
                <i />
                {row}
              </div>
            ),
          )}
        </div>
      </div>
    );
  }
  if (app === "calendar") {
    return (
      <div className="mac-app mac-app--calendar">
        {["Mon", "Tue", "Wed", "Thu", "Fri"].map((day, index) => (
          <div key={day} className="mac-app__day">
            <b>{day}</b>
            {index === 1 ? <span className="mac-app__event mac-app__event--a">10:30 Site visit</span> : null}
            {index === 2 ? <span className="mac-app__event mac-app__event--b">2:00 Call back client</span> : null}
            {index === 3 ? <span className="mac-app__event mac-app__event--c">9:00 Quote review</span> : null}
          </div>
        ))}
      </div>
    );
  }
  if (app === "payment") {
    return (
      <div className="mac-app mac-app--payment">
        <div className="mac-app__amount">{detail ?? "$150.00"}</div>
        <div className="mac-app__field">Card number · 4242 4242 4242 4242 (test)</div>
        <div className="mac-app__field">Description · Call-out fee</div>
        <div className="mac-app__pay">Charge (test mode, nothing is sent)</div>
      </div>
    );
  }
  if (app === "phone") {
    return (
      <div className="mac-app mac-app--phone">
        <div className="mac-app__ring" />
        <b>Calling {detail ?? "contact"}…</b>
        <span>Drawn only. No real call is placed.</span>
      </div>
    );
  }
  if (app === "notes") {
    return (
      <div className="mac-app mac-app--notes">
        <b>New note</b>
        <p>{detail ?? "Start typing…"}</p>
      </div>
    );
  }
  if (app === "messages") {
    return (
      <div className="mac-app mac-app--messages">
        <span className="mac-app__bubble">Running 10 min late</span>
        <span className="mac-app__bubble mac-app__bubble--me">No worries, see you soon</span>
      </div>
    );
  }
  return (
    <div className="mac-app mac-app--browser">
      <div className="mac-app__field">{detail ?? "Search or enter website name"}</div>
      <i />
      <i />
      <i />
    </div>
  );
}

export function ComputerDesktop({
  screen,
  desk,
  text,
  onDeskChange,
  voiceApp = null,
  voiceSeq = 0,
  voiceDetail,
}: {
  screen: DemoScreen;
  desk: Desk;
  text: DemoTranslator;
  /** Present only where the user has control; makes windows draggable and the dock clickable. */
  onDeskChange?: (update: (desk: Desk) => Desk) => void;
  /** An app a spoken request opened; drawn as a focused window on top of the desk. */
  voiceApp?: MacApp | null;
  /** Bumps on every new request so the same app re-animates. */
  voiceSeq?: number;
  voiceDetail?: string;
}) {
  const deskRef = useRef<HTMLDivElement | null>(null);
  const live = Boolean(onDeskChange);
  const clock = useMenuClock();
  const [dotStep, setDotStep] = useState(0);

  // The agent's "moving dots": a short trail that hops between targets on the drawn Mac.
  // Idle it tours the dock, menu bar and windows; a voice request walks menu → dock icon → window.
  const targets = useMemo<DeskPoint[]>(() => {
    if (voiceApp) {
      return [
        { x: 12, y: 2.4 },
        dockIconCenter(dockIndex(voiceApp)),
        { x: VOICE_WINDOW.x + VOICE_WINDOW.w / 2, y: VOICE_WINDOW.y + 10 },
        { x: VOICE_WINDOW.x + VOICE_WINDOW.w * 0.42, y: VOICE_WINDOW.y + VOICE_WINDOW.h * 0.55 },
      ];
    }
    const app = desk.pos.app;
    const list = desk.pos.list;
    return [
      dockIconCenter(dockIndex("app")),
      { x: app.x + DESK_SIZE.app.w * 0.35, y: app.y + 14 },
      { x: app.x + DESK_SIZE.app.w * 0.55, y: app.y + 30 },
      { x: list.x + DESK_SIZE.list.w * 0.5, y: list.y + 24 },
      dockIconCenter(dockIndex("list")),
      { x: 88, y: 2.4 },
    ];
  }, [voiceApp, desk.pos.app, desk.pos.list]);

  useEffect(() => {
    setDotStep(0);
    const timer = window.setInterval(
      () =>
        setDotStep((step) => (voiceApp ? Math.min(step + 1, targets.length - 1) : (step + 1) % targets.length)),
      voiceApp ? 700 : 1700,
    );
    return () => window.clearInterval(timer);
  }, [targets, voiceApp, voiceSeq]);
  const dot = targets[Math.min(dotStep, targets.length - 1)] ?? { x: 50, y: 50 };

  function startDrag(id: DeskWindowId, event: ReactPointerEvent<HTMLDivElement>) {
    const rect = deskRef.current?.getBoundingClientRect();
    if (!onDeskChange || !rect || event.button !== 0) {
      return;
    }
    const target = event.currentTarget;
    const pointerId = event.pointerId;
    target.setPointerCapture(pointerId);
    const origin = desk.pos[id];
    const startX = event.clientX;
    const startY = event.clientY;
    const size = DESK_SIZE[id];
    onDeskChange((current) => raise(current, id));
    const move = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) {
        return;
      }
      const x = origin.x + ((moveEvent.clientX - startX) / rect.width) * 100;
      const y = origin.y + ((moveEvent.clientY - startY) / rect.height) * 100;
      onDeskChange((current) => ({
        ...current,
        pos: {
          ...current.pos,
          [id]: {
            x: Math.min(92, Math.max(8 - size.w, x)),
            // Stay below the menu bar.
            y: Math.min(88, Math.max(5, y)),
          },
        },
      }));
    };
    const stop = (stopEvent: PointerEvent) => {
      if (stopEvent.pointerId !== pointerId) {
        return;
      }
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", stop);
      target.removeEventListener("pointercancel", stop);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
    target.addEventListener("pointercancel", stop);
  }

  function windowStyle(id: DeskWindowId): CSSProperties {
    const { x, y } = desk.pos[id];
    return {
      left: `${x}%`,
      top: `${Math.max(5, y)}%`,
      width: `${DESK_SIZE[id].w}%`,
      height: `${DESK_SIZE[id].h}%`,
      zIndex: desk.order.indexOf(id) + 1,
    };
  }

  function windowBar(id: DeskWindowId | "voice", label?: string) {
    return (
      <div
        className="product-demo__window-bar mac-window-bar"
        onPointerDown={live && id !== "voice" ? (event) => startDrag(id, event) : undefined}
      >
        <span className="mac-light mac-light--close" />
        <span className="mac-light mac-light--min" />
        <span className="mac-light mac-light--max" />
        <div className="product-demo__window-url">{label}</div>
      </div>
    );
  }

  const front = voiceApp ? MAC_APP_LABEL[voiceApp] : desk.order.at(-1) === "list" ? "Finder" : "Safari";
  const openApps = new Set<MacDockItem["id"]>(["list", "app", ...(voiceApp ? [voiceApp] : [])]);

  return (
    <div ref={deskRef} className={`product-demo__desktop mac-desktop${live ? " is-live" : ""}`}>
      <div className="mac-menubar" aria-hidden="true">
        <svg className="mac-menubar__apple" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="6" /></svg>
        <b>{front}</b>
        <span>File</span>
        <span>Edit</span>
        <span>View</span>
        <span className="mac-menubar__wide">Window</span>
        <span className="mac-menubar__wide">Help</span>
        <span className="mac-menubar__notch" />
        <span className="mac-menubar__right">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0" />
            <circle cx="12" cy="19" r="1" fill="currentColor" />
          </svg>
          <i className="mac-menubar__battery" />
          <span suppressHydrationWarning>{clock}</span>
        </span>
      </div>
      {screen.lines.length > 0 ? (
        <>
          <div
            className="product-demo__window product-demo__window--list"
            style={windowStyle("list")}
            onPointerDown={
              live ? () => onDeskChange?.((current) => raise(current, "list")) : undefined
            }
          >
            {windowBar("list", "Finder")}
            <div className="product-demo__window-split">
              <div className="product-demo__window-side">
                {LIST_ROWS.slice(0, 5).map((width) => (
                  <i key={width} style={{ width: `${width}%` }} />
                ))}
              </div>
              <div className="product-demo__window-rows">
                {LIST_ROWS.map((width) => (
                  <div key={width}>
                    <span className="product-demo__window-check">✓</span>
                    <i style={{ width: `${width}%` }} />
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div
            className="product-demo__window product-demo__window--app"
            style={windowStyle("app")}
            onPointerDown={
              live ? () => onDeskChange?.((current) => raise(current, "app")) : undefined
            }
          >
            {windowBar("app", screen.host)}
            <div className="product-demo__window-body">
              <div className="product-demo__window-title">{screen.title}</div>
              {screen.lines.map((line, index) => (
                <div key={line} className="product-demo__window-line">
                  <span />
                  <div>
                    {line}
                    <i style={{ width: `${LIST_ROWS[index] ?? 50}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : null}
      {voiceApp ? (
        <div
          key={`voice-${voiceSeq}`}
          className={`product-demo__window mac-voice-window mac-voice-window--${voiceApp}`}
          style={{
            left: `${VOICE_WINDOW.x}%`,
            top: `${VOICE_WINDOW.y}%`,
            width: `${VOICE_WINDOW.w}%`,
            height: `${VOICE_WINDOW.h}%`,
            zIndex: 6,
          }}
        >
          {windowBar("voice", MAC_APP_LABEL[voiceApp])}
          <VoiceWindowBody app={voiceApp} detail={voiceDetail} />
        </div>
      ) : null}
      <div className="product-demo__dock mac-dock">
        {MAC_DOCK.map((app) => {
          const className = `product-demo__dock-icon mac-dock__icon${openApps.has(app.id) ? " is-open" : ""}${voiceApp === app.id ? " is-launching" : ""}`;
          const style = { background: app.bg, color: "#fff" };
          const opensWindow = app.id === "app" || app.id === "list";
          return live && opensWindow ? (
            <button
              key={app.id}
              type="button"
              className={className}
              style={style}
              aria-label={app.id === "app" ? screen.host : text("Files")}
              onClick={() => onDeskChange?.((current) => raise(current, app.id as DeskWindowId))}
            >
              {app.icon}
            </button>
          ) : (
            <span key={`${app.id}-${voiceApp === app.id ? voiceSeq : 0}`} className={className} style={style}>
              {app.icon}
            </span>
          );
        })}
      </div>
      <div className="mac-dots" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className={`mac-dots__dot mac-dots__dot--${index}`}
            style={{ left: `${dot.x}%`, top: `${dot.y}%` }}
          />
        ))}
      </div>
    </div>
  );
}

export function Thread({
  messages,
  text,
  screen,
  desk,
  onOpenComputer,
}: {
  messages: DemoMessage[];
  text: DemoTranslator;
  screen: DemoScreen;
  desk: Desk;
  onOpenComputer: () => void;
}) {
  return (
    <>
      {messages.map((message, index) => {
        if (message.type === "time") {
          return (
            <div key={`time-${index}`} className="product-demo__time">
              {message.text}
            </div>
          );
        }
        if (message.type === "meta") {
          return (
            <div key={`meta-${index}`} className="product-demo__meta">
              {message.text}
            </div>
          );
        }
        if (message.type === "card") {
          return (
            <div key={`card-${index}`} className="product-demo__message product-demo__message--bot">
              <div className="product-demo__card">
                {message.lines.map((line) => (
                  <div key={`${line.k}-${line.v}`} className="product-demo__card-line">
                    <span className="product-demo__card-check">✓</span>
                    <strong>{line.k}</strong>
                    <span className="product-demo__card-arrow">→</span>
                    <span>{line.v}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        }
        if (message.type === "computer") {
          return (
            <div
              key={`computer-${index}`}
              className="product-demo__message product-demo__message--bot"
            >
              <div className="product-demo__computer">
                <div className="product-demo__computer-head">
                  <strong>{text("Computer")}</strong>
                  <span>{text("Done")}</span>
                </div>
                <p>{message.text}</p>
                <button
                  type="button"
                  className="product-demo__computer-shot"
                  onClick={onOpenComputer}
                  aria-label={text("Take control of computer")}
                >
                  <ComputerDesktop screen={screen} desk={desk} text={text} />
                </button>
              </div>
            </div>
          );
        }
        if (message.type === "typing") {
          return (
            <div
              key={`typing-${index}`}
              className="product-demo__message product-demo__message--bot"
            >
              <div className="product-demo__bubble product-demo__bubble--typing">
                {text("working…")}
              </div>
            </div>
          );
        }
        return (
          <div
            key={`${message.type}-${index}`}
            className={`product-demo__message product-demo__message--${message.type}`}
          >
            <div className={`product-demo__bubble product-demo__bubble--${message.type}`}>
              {message.text}
            </div>
          </div>
        );
      })}
    </>
  );
}

function OnboardThread({
  answers,
  onAnswer,
  text,
  lookup,
}: {
  answers: string[];
  onAnswer: (value: string) => void;
  text: DemoTranslator;
  lookup: DemoLookup;
}) {
  return (
    <>
      <div className="product-demo__time">{text("Today")}</div>
      <div className="product-demo__message product-demo__message--bot">
        <div className="product-demo__bubble product-demo__bubble--bot">
          {text("Hey Avery. Good to meet you.")}
        </div>
      </div>
      {ONBOARD.map((step, index) => {
        const answer = answers[index];
        if (answer !== undefined) {
          const letter = String.fromCharCode(
            65 +
              Math.max(
                0,
                step.opts.findIndex((opt) => opt === answer),
              ),
          );
          return (
            <Fragment key={step.q}>
              <div className="product-demo__choice product-demo__choice--done">
                <div className="product-demo__choice-q">{text(step.q)}</div>
                <div className="product-demo__choice-picked">
                  <span className="product-demo__choice-letter">{letter}</span>
                  <span>{lookup(answer)}</span>
                  <span className="product-demo__choice-check">✓</span>
                </div>
              </div>
              <div className="product-demo__message product-demo__message--bot">
                <div className="product-demo__bubble product-demo__bubble--bot">
                  {text(step.ack, { answer: lookup(answer) })}
                </div>
              </div>
            </Fragment>
          );
        }
        if (answers.length !== index) {
          return null;
        }
        return (
          <div key={step.q} className="product-demo__choice">
            <div className="product-demo__choice-q">{text(step.q)}</div>
            <div className="product-demo__choice-sub">{text(step.sub)}</div>
            <div className="product-demo__choice-opts">
              {step.opts.map((opt, optIndex) => (
                <button key={opt} type="button" onClick={() => onAnswer(opt)}>
                  <span className="product-demo__choice-letter">
                    {String.fromCharCode(65 + optIndex)}
                  </span>
                  <span>{text(opt)}</span>
                </button>
              ))}
            </div>
            <div className="product-demo__choice-own">{text("Type your own answer")}</div>
          </div>
        );
      })}
      {answers.length === ONBOARD.length ? (
        <div className="product-demo__message product-demo__message--bot">
          <div className="product-demo__bubble product-demo__bubble--bot">
            {text(
              "That’s everything I need. Give me a first job whenever you’re ready. I’ll ask before anything leaves the building.",
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}

export function ProductDemo({
  bots: initialBots,
  strings,
}: {
  bots: DemoBot[];
  strings: DemoMessages;
}) {
  const text: DemoTranslator = (source, values) => fillDemoText(strings, source, values);
  const lookup: DemoLookup = (source, values) => lookupDemoText(strings, source, values);
  const [bots, setBots] = useState<LiveBot[]>(() => cloneBots(initialBots));
  const [activeId, setActiveId] = useState("inbox");
  const [panelOpen, setPanelOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const [panelMode, setPanelMode] = useState<PanelMode>("computer");
  const [hasControl, setHasControl] = useState(false);
  const [takeover, setTakeover] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [desk, setDesk] = useState<Desk>(DEFAULT_DESK);
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [extra, setExtra] = useState<ExtraMessages>({});
  const [routineDraft, setRoutineDraft] = useState<RoutineDraft | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const widePanelRef = useRef(true);

  const active = bots.find((bot) => bot.id === activeId) ?? bots[0];
  const messages = useMemo(() => {
    if (!active) {
      return [];
    }
    return active.thread.concat(extra[active.id] ?? []);
  }, [active, extra]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return bots;
    }
    return bots.filter((bot) => `${bot.name} ${bot.preview}`.toLowerCase().includes(needle));
  }, [bots, query]);

  const onboardingOpen = Boolean(active?.onboarding && active.answers.length < ONBOARD.length);

  useEffect(() => {
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    setHasControl(false);
    setTakeover(false);
  }, [activeId]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [active?.id, messages.length, active?.answers.length]);

  useEffect(() => {
    return () => {
      for (const timer of timersRef.current) {
        window.clearTimeout(timer);
      }
    };
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 860px)");
    const sync = () => setCompact(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  // Phone widths show one screen at a time, so the bot list starts hidden behind
  // the hamburger and the side panel stays closed until asked for. Growing the
  // window back restores however the panel was left at wide widths: this effect
  // only runs when `compact` flips, so it closes over that render's panelOpen.
  useEffect(() => {
    if (compact) {
      widePanelRef.current = panelOpen;
      setPanelOpen(false);
    } else {
      setMenuOpen(false);
      setPanelOpen(widePanelRef.current);
    }
  }, [compact]);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeMenu();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  useEffect(() => {
    if (!takeover) {
      return;
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setTakeover(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [takeover]);

  if (!active) {
    return null;
  }

  function schedule(callback: () => void, delayMs: number) {
    const timer = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((pending) => pending !== timer);
      callback();
    }, delayMs);
    timersRef.current.push(timer);
  }

  function closeMenu() {
    if (!menuOpen) {
      return;
    }
    setMenuOpen(false);
    // The drawer is hidden from the focus order once closed, so hand focus back
    // to the control that opened it.
    menuButtonRef.current?.focus();
  }

  function openComputer() {
    setPanelOpen(true);
    setPanelMode("computer");
    setRoutineDraft(null);
  }

  function toggleComputer() {
    if (panelOpen && panelMode === "computer") {
      setPanelOpen(false);
      return;
    }
    openComputer();
  }

  function openSettings() {
    setPanelOpen(true);
    setPanelMode("settings");
    setRoutineDraft(null);
  }

  function openRoutine(routine: DemoRoutine | null, index: number | null) {
    setPanelOpen(true);
    setPanelMode("routine");
    setRoutineDraft({
      index,
      name: routine?.name ?? "",
      instruction: routine?.instruction ?? "",
      active: routine?.active ?? true,
      triggers: routine ? [parseWhen(routine.when)] : [],
      runs: routine?.runs?.map((run) => ({ ...run })) ?? [],
      sourceWhen: routine?.when,
    });
  }

  function patchActive(patch: Partial<LiveBot>) {
    setBots((current) => current.map((bot) => (bot.id === activeId ? { ...bot, ...patch } : bot)));
  }

  function changeRoutine(patch: Partial<RoutineDraft>) {
    setRoutineDraft((current) => {
      if (!current) return current;
      // Drop opaque sourceWhen once the user edits triggers so an explicit
      // daily 9:00 AM choice is not overwritten by the seeded custom label.
      if (patch.triggers !== undefined) {
        return { ...current, ...patch, sourceWhen: undefined };
      }
      return { ...current, ...patch };
    });
  }

  function persistRoutine(draftState: RoutineDraft) {
    const index = draftState.index ?? active.routines.length;
    const next: DemoRoutine = {
      name: draftState.name.trim() || text("Untitled routine"),
      when: resolveRoutineWhen(draftState.triggers, draftState.sourceWhen),
      instruction: draftState.instruction,
      active: draftState.active,
      runs: draftState.runs,
    };
    setBots((current) =>
      current.map((bot) => {
        if (bot.id !== activeId) {
          return bot;
        }
        const routines = [...bot.routines];
        if (index === routines.length) {
          routines.push(next);
        } else {
          routines[index] = next;
        }
        return { ...bot, routines };
      }),
    );
    return index;
  }

  function saveRoutine() {
    if (!routineDraft) {
      return;
    }
    persistRoutine(routineDraft);
    openComputer();
  }

  function deleteRoutine() {
    if (routineDraft?.index !== null && routineDraft) {
      patchActive({ routines: active.routines.filter((_, index) => index !== routineDraft.index) });
    }
    openComputer();
  }

  function startNewBot() {
    const color = BOT_COLORS[bots.length % BOT_COLORS.length] ?? "#14B8A6";
    const bot: LiveBot = {
      id: `bot-${Date.now()}`,
      name: text("New bot"),
      color,
      time: text("Now"),
      preview: text("Say what you want this bot doing"),
      title: "",
      description: "",
      onboarding: true,
      answers: [],
      routines: [],
      screen: { host: "desktop", title: text("Computer is stopped"), lines: [] },
      thread: [],
      reply: text("on it. tell me the job and i’ll get started."),
    };
    setBots((current) => [bot, ...current]);
    setActiveId(bot.id);
    setDraft("");
    closeMenu();
    openSettings();
  }

  function answerOnboard(value: string) {
    if (!active.onboarding || active.answers.length >= ONBOARD.length) {
      return;
    }
    patchActive({ answers: [...active.answers, value] });
  }

  function closeOverlay() {
    setTakeover(false);
  }

  function releaseControl() {
    setHasControl(false);
    closeOverlay();
  }

  function takeControl() {
    setHasControl(true);
    setTakeover(true);
  }

  function appendMessage(botId: string, message: DemoMessage) {
    setExtra((current) => ({
      ...current,
      [botId]: [...(current[botId] ?? []), message],
    }));
  }

  function send() {
    const text = draft.trim();
    if (!text) {
      return;
    }
    setDraft("");
    if (onboardingOpen) {
      answerOnboard(text);
      return;
    }
    const botId = active.id;
    const reply = active.reply;
    appendMessage(botId, { type: "user", text });
    schedule(() => appendMessage(botId, { type: "typing" }), 280);
    schedule(() => {
      setExtra((current) => {
        const withoutTyping = (current[botId] ?? []).filter((message) => message.type !== "typing");
        return { ...current, [botId]: [...withoutTyping, { type: "bot", text: reply }] };
      });
    }, 1350);
  }

  function selectBot(id: string) {
    setActiveId(id);
    setDesk(DEFAULT_DESK);
    closeMenu();
    if (panelMode === "routine") {
      setPanelMode("computer");
      setRoutineDraft(null);
    }
  }

  function patchTrigger(index: number, patch: Partial<Trigger>) {
    changeRoutine({
      triggers: (routineDraft?.triggers ?? []).map((trigger, triggerIndex) =>
        triggerIndex === index ? { ...trigger, ...patch } : trigger,
      ),
    });
  }

  function testRun() {
    if (!routineDraft?.name.trim()) {
      return;
    }
    const completedRun: DemoRoutineRun = {
      mark: "●",
      color: "#4ECB71",
      text: text("Completed"),
      time: text("Just now"),
    };
    const index = persistRoutine({
      ...routineDraft,
      runs: [...routineDraft.runs, completedRun],
    });
    setRoutineDraft((current) =>
      current
        ? {
            ...current,
            index,
            runs: [...current.runs, completedRun],
          }
        : current,
    );
    appendMessage(active.id, {
      type: "meta",
      text: text("Routine ran · {name}", { name: routineDraft.name }),
    });
  }

  return (
    <div className="product-demo" data-product-demo-ready={isHydrated ? "true" : undefined}>
      <div className={`product-demo__frame${panelOpen ? "" : " is-collapsed"}`}>
        <aside
          id="product-demo-bots"
          className={`product-demo__sidebar${menuOpen ? " is-open" : ""}`}
          aria-hidden={compact && !menuOpen}
          inert={compact && !menuOpen}
        >
          <div className="product-demo__chrome">
            <div className="product-demo__traffic" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <span className="product-demo__drawer-title">{text("Bots")}</span>
            <div className="product-demo__chrome-actions">
              <button
                type="button"
                className="product-demo__new"
                aria-label={text("New bot")}
                onClick={startNewBot}
              >
                +
              </button>
              <button
                type="button"
                className="product-demo__sidebar-close"
                aria-label={text("Hide bots")}
                onClick={closeMenu}
              >
                ✕
              </button>
            </div>
          </div>
          <label className="product-demo__search">
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={text("Search")}
            />
          </label>
          <div className="product-demo__bot-list">
            {filtered.map((bot) => {
              const isActive = bot.id === active.id;
              return (
                <button
                  key={bot.id}
                  type="button"
                  className={`product-demo__bot-row${isActive ? " is-active" : ""}`}
                  onClick={() => selectBot(bot.id)}
                >
                  <LandingBotAvatar color={bot.color} size={38} />
                  <span className="product-demo__bot-copy">
                    <span className="product-demo__bot-meta">
                      <span className="product-demo__bot-name">{bot.name}</span>
                      <span className="product-demo__bot-time">{bot.time}</span>
                    </span>
                    <span className="product-demo__bot-preview">{previewForBot(bot, extra)}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="product-demo__user">
            <span className="product-demo__user-badge">AK</span>
            <span>Avery Kim</span>
          </div>
        </aside>

        {menuOpen ? (
          <button
            type="button"
            className="product-demo__scrim"
            aria-label={text("Hide bots")}
            onClick={closeMenu}
          />
        ) : null}

        <main className="product-demo__main">
          <div className="product-demo__topbar">
            <div className="product-demo__topbar-left">
              <button
                type="button"
                ref={menuButtonRef}
                className="product-demo__menu-btn"
                aria-label={text("Show bots")}
                aria-expanded={menuOpen}
                aria-controls="product-demo-bots"
                onClick={() => setMenuOpen(true)}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                >
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </button>
              <button type="button" className="product-demo__name-btn" onClick={openSettings}>
                <LandingBotAvatar color={active.color} size={28} />
                <span className="product-demo__active-name">{active.name}</span>
              </button>
            </div>
            <button
              type="button"
              className="product-demo__panel-toggle"
              aria-pressed={panelOpen && panelMode === "computer"}
              aria-label={text("Toggle computer panel")}
              title={text("Computer")}
              onClick={toggleComputer}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
              >
                <rect x="2" y="4" width="20" height="13" rx="2" />
                <path d="M8 21h8M12 17v4" />
              </svg>
            </button>
          </div>

          <div className="product-demo__thread" ref={scrollRef}>
            {active.onboarding ? (
              <OnboardThread
                answers={active.answers}
                onAnswer={answerOnboard}
                text={text}
                lookup={lookup}
              />
            ) : null}
            {messages.length === 0 && !active.onboarding ? (
              <div className="product-demo__empty-thread">
                {text("Message {name} to give it a first job.", { name: active.name })}
              </div>
            ) : (
              <Thread
                messages={messages}
                text={text}
                screen={active.screen}
                desk={desk}
                onOpenComputer={takeControl}
              />
            )}
          </div>

          <div className="product-demo__composer">
            <div className="product-demo__input-shell">
              <span className="product-demo__composer-plus" aria-hidden="true">
                +
              </span>
              <input
                type="text"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    send();
                  }
                }}
                placeholder={
                  onboardingOpen
                    ? text("Type your own answer")
                    : text("Message {name}", { name: active.name })
                }
                aria-label={
                  onboardingOpen
                    ? text("Type your own answer")
                    : text("Message {name}", { name: active.name })
                }
              />
              <button
                type="button"
                className="product-demo__send"
                onClick={send}
                aria-label={text("Send")}
              >
                ↑
              </button>
            </div>
          </div>
        </main>

        {panelOpen ? (
          <aside className="product-demo__panel">
            {panelMode !== "routine" ? (
              <div className="product-demo__panel-head">
                <span>
                  {panelMode === "settings"
                    ? text("settings")
                    : text("{name}’s computer", { name: active.name })}
                </span>
                <div className="product-demo__panel-actions">
                  <button type="button" aria-label={text("Bot settings")} onClick={openSettings}>
                    <svg
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                    >
                      <circle cx="12" cy="12" r="3" />
                      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6h.09A1.65 1.65 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-label={text("Close panel")}
                    onClick={() => setPanelOpen(false)}
                  >
                    ✕
                  </button>
                </div>
              </div>
            ) : null}

            {panelMode === "computer" ? (
              <>
                <button
                  type="button"
                  className="product-demo__screen"
                  onClick={takeControl}
                  aria-label={hasControl ? text("Open computer") : text("Take control of computer")}
                >
                  <ComputerDesktop screen={active.screen} desk={desk} text={text} />
                </button>
                <div className="product-demo__screen-meta">
                  {hasControl ? <span>{text("You have control")}</span> : null}
                  <button
                    type="button"
                    className="product-demo__text-btn"
                    onClick={() => (hasControl ? releaseControl() : takeControl())}
                  >
                    {hasControl ? text("Release") : text("Take control")}
                  </button>
                </div>
                <div className="product-demo__panel-label">{text("Routines")}</div>
                {active.routines.length === 0 ? (
                  <div className="product-demo__empty-routines">
                    <p>{text("Routines are recurring tasks this agent runs on a schedule.")}</p>
                    <button
                      type="button"
                      className="product-demo__ghost-btn"
                      onClick={() => openRoutine(null, null)}
                    >
                      {text("Create routine")}
                    </button>
                  </div>
                ) : (
                  <>
                    {active.routines.map((routine, index) => (
                      <button
                        key={`${routine.name}-${index}`}
                        type="button"
                        className="product-demo__routine"
                        onClick={() => openRoutine(routine, index)}
                      >
                        <span className="product-demo__routine-icon">◷</span>
                        <span className="product-demo__routine-name">{routine.name}</span>
                        <span className="product-demo__routine-when">
                          {displayedWhen(routine.when, lookup)}
                        </span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="product-demo__quiet"
                      onClick={() => openRoutine(null, null)}
                    >
                      {text("+ New routine")}
                    </button>
                  </>
                )}
              </>
            ) : null}

            {panelMode === "settings" ? (
              <div className="product-demo__settings">
                <div className="product-demo__settings-avatar">
                  <LandingBotAvatar color={active.color} size={72} />
                </div>
                <label className="product-demo__field">
                  {text("Name")}
                  <input
                    value={active.name}
                    placeholder={text("Name this agent")}
                    onChange={(event) => patchActive({ name: event.target.value })}
                  />
                </label>
                <label className="product-demo__field">
                  {text("Title")}
                  <input
                    value={active.title}
                    placeholder={text("Describe what this agent does")}
                    onChange={(event) => patchActive({ title: event.target.value })}
                  />
                </label>
                <label className="product-demo__field">
                  {text("Description")}
                  <textarea
                    rows={4}
                    value={active.description}
                    placeholder={text("What this agent is for")}
                    onChange={(event) => patchActive({ description: event.target.value })}
                  />
                </label>
              </div>
            ) : null}

            {panelMode === "routine" && routineDraft ? (
              <div className="product-demo__routine-editor">
                <div className="product-demo__routine-nav">
                  <button type="button" onClick={saveRoutine} aria-label={text("Back to computer")}>
                    ‹
                  </button>
                  <span>{text("Routine")}</span>
                  <button
                    type="button"
                    onClick={() => setPanelOpen(false)}
                    aria-label={text("Close panel")}
                  >
                    ✕
                  </button>
                </div>
                <div className="product-demo__routine-toolbar">
                  <button
                    type="button"
                    className={`product-demo__switch${routineDraft.active ? " is-on" : ""}`}
                    aria-pressed={routineDraft.active}
                    onClick={() => changeRoutine({ active: !routineDraft.active })}
                  >
                    <span />
                  </button>
                  <span>{routineDraft.active ? text("Active") : text("Paused")}</span>
                  <button type="button" className="product-demo__ghost-btn" onClick={deleteRoutine}>
                    {text("Delete")}
                  </button>
                  <button
                    type="button"
                    className="product-demo__ghost-btn"
                    disabled={!routineDraft.name.trim()}
                    onClick={testRun}
                  >
                    {text("Test run")}
                  </button>
                </div>
                <label className="product-demo__field">
                  {text("Name")}
                  <input
                    value={routineDraft.name}
                    placeholder={text("Name this routine")}
                    onChange={(event) => changeRoutine({ name: event.target.value })}
                  />
                </label>
                <label className="product-demo__field">
                  {text("Instruction")}
                  <textarea
                    rows={4}
                    value={routineDraft.instruction}
                    placeholder={text("What should this routine do each time it runs?")}
                    onChange={(event) => changeRoutine({ instruction: event.target.value })}
                  />
                </label>
                <div className="product-demo__field">
                  {text("When to run")}
                  {routineDraft.triggers.length === 0 ? (
                    <button
                      type="button"
                      className="product-demo__add-schedule"
                      onClick={() => changeRoutine({ triggers: [defaultTrigger()] })}
                    >
                      {text("+ Add schedule")}
                    </button>
                  ) : (
                    <div className="product-demo__triggers">
                      {routineDraft.triggers.map((trigger, index) => {
                        const { lead, detail } = describeTrigger(trigger, lookup);
                        const timed = [
                          "Every day",
                          "Weekdays",
                          "Every week",
                          "Every month",
                        ].includes(trigger.freq);
                        return (
                          <div key={`${trigger.freq}-${index}`} className="product-demo__trigger">
                            <div className="product-demo__trigger-head">
                              <span>
                                {lead} {detail}
                              </span>
                              <button
                                type="button"
                                aria-label={text("Remove schedule")}
                                onClick={() =>
                                  changeRoutine({
                                    triggers: routineDraft.triggers.filter(
                                      (_, triggerIndex) => triggerIndex !== index,
                                    ),
                                  })
                                }
                              >
                                ✕
                              </button>
                            </div>
                            <div className="product-demo__trigger-row">
                              <select
                                value={trigger.freq}
                                onChange={(event) =>
                                  patchTrigger(index, { freq: event.target.value })
                                }
                              >
                                {FREQS.map((freq) => (
                                  <option key={freq} value={freq}>
                                    {text(freq)}
                                  </option>
                                ))}
                              </select>
                              {trigger.freq === "Interval" ? (
                                <>
                                  <span>{text("every")}</span>
                                  <select
                                    value={String(trigger.n)}
                                    onChange={(event) =>
                                      patchTrigger(index, { n: Number(event.target.value) })
                                    }
                                  >
                                    {NUMBERS.map((n) => (
                                      <option key={n} value={n}>
                                        {n}
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    value={trigger.unit}
                                    onChange={(event) =>
                                      patchTrigger(index, { unit: event.target.value })
                                    }
                                  >
                                    {UNITS.map((unit) => (
                                      <option key={unit} value={unit}>
                                        {text(unit)}
                                      </option>
                                    ))}
                                  </select>
                                </>
                              ) : null}
                              {timed ? (
                                <>
                                  <span>{text("at")}</span>
                                  <select
                                    value={trigger.time}
                                    onChange={(event) =>
                                      patchTrigger(index, { time: event.target.value })
                                    }
                                  >
                                    {TIMES.map((time) => (
                                      <option key={time} value={time}>
                                        {text(time)}
                                      </option>
                                    ))}
                                  </select>
                                </>
                              ) : null}
                              {trigger.freq === "Advanced" ? (
                                <input
                                  value={trigger.cron}
                                  placeholder="*/3 * * * *"
                                  onChange={(event) =>
                                    patchTrigger(index, { cron: event.target.value })
                                  }
                                />
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        className="product-demo__quiet"
                        onClick={() =>
                          changeRoutine({ triggers: [...routineDraft.triggers, defaultTrigger()] })
                        }
                      >
                        {text("+ Add another")}
                      </button>
                    </div>
                  )}
                </div>
                <div className="product-demo__field">
                  {text("Run history")}
                  {routineDraft.runs.length === 0 ? (
                    <p className="product-demo__muted">{text("No runs yet")}</p>
                  ) : (
                    <ul className="product-demo__runs">
                      {routineDraft.runs.map((run, index) => (
                        <li key={`${run.text}-${index}`}>
                          <span style={{ color: run.color }}>{run.mark}</span>
                          <span>{run.text}</span>
                          <span>{run.time}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : null}
          </aside>
        ) : null}

        {takeover ? (
          <div className="product-demo__stage">
            <div className="product-demo__takeover">
              <div className="product-demo__takeover-bar">
                <div className="product-demo__takeover-who">
                  <LandingBotAvatar color={active.color} size={32} />
                  <span>{text("{name}’s computer", { name: active.name })}</span>
                  <span className="product-demo__takeover-pill">{text("You have control")}</span>
                </div>
                <div className="product-demo__takeover-actions">
                  <button
                    type="button"
                    className="product-demo__outline-btn"
                    onClick={releaseControl}
                  >
                    {text("Release")}
                  </button>
                  <button
                    type="button"
                    className="product-demo__takeover-close"
                    onClick={closeOverlay}
                    aria-label={text("Close computer")}
                  >
                    ✕
                  </button>
                </div>
              </div>
              <div className="product-demo__takeover-screen">
                <ComputerDesktop
                  screen={active.screen}
                  desk={desk}
                  text={text}
                  onDeskChange={setDesk}
                />
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
