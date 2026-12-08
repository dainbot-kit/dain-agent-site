import { useEffect, useRef, useState } from "react";
import type { DemoScreen } from "../demo";
import type { DemoTranslator, MacApp } from "./ProductDemo";
import { ComputerDesktop, DEFAULT_DESK } from "./ProductDemo";

type Status = "idle" | "listening" | "thinking" | "done" | "error";
type Result = { text: string; intent: { app: string | null; apps?: string[]; line: string; detail?: string } };
type Recording = { stop: () => Promise<Result | null> };

const SCREEN: DemoScreen = {
  host: "agent desk.local",
  title: "Today",
  lines: ["3 jobs booked", "2 quotes waiting", "1 payment due"],
};
const text = ((source: string) => source) as DemoTranslator;
const SAMPLES = [
  { file: "/voice-samples/open-mail.wav", label: "“Open my mail”" },
  { file: "/voice-samples/check-calendar.wav", label: "“Check my calendar for Thursday”" },
  { file: "/voice-samples/take-payment.wav", label: "“Take a payment of 150 dollars”" },
];
const IS_PUBLIC = import.meta.env.PUBLIC_SITE_MODE === "public";
const MAC_APPS = new Set(["mail", "calendar", "payment", "browser", "files", "notes", "phone", "messages"]);

/** Talk to the drawn Mac: mic → box (local whisper.cpp) → transcript → intent → Mac animates. */
export function VoiceMac() {
  const [status, setStatus] = useState<Status>("idle");
  const [transcript, setTranscript] = useState("");
  const [intentLine, setIntentLine] = useState("");
  const [voiceApp, setVoiceApp] = useState<MacApp | null>(null);
  const [detail, setDetail] = useState<string | undefined>();
  const [seq, setSeq] = useState(0);
  const [note, setNote] = useState("");
  const recording = useRef<Recording | null>(null);
  const chain = useRef<number[]>([]);
  useEffect(() => () => chain.current.forEach((t) => window.clearTimeout(t)), []);

  function apply(result: Result | null) {
    if (!result) {
      setStatus("idle");
      return;
    }
    setTranscript(result.text || "(silence)");
    setIntentLine(result.intent.line);
    const app = result.intent.app;
    setVoiceApp(app && MAC_APPS.has(app) ? (app as MacApp) : null);
    setDetail(result.intent.detail);
    setSeq((n) => n + 1);
    setStatus("done");
    // "open mail and check the calendar": act out each app in turn.
    chain.current.forEach((t) => window.clearTimeout(t));
    chain.current = (result.intent.apps ?? [])
      .slice(1)
      .filter((next) => MAC_APPS.has(next))
      .map((next, index) =>
        window.setTimeout(() => {
          setVoiceApp(next as MacApp);
          setDetail(undefined);
          setSeq((n) => n + 1);
        }, 3200 * (index + 1)),
      );
  }

  async function stop() {
    const current = recording.current;
    if (!current) return;
    recording.current = null;
    setStatus("thinking");
    try {
      apply(await current.stop());
    } catch {
      setStatus("error");
      setNote("The box couldn't transcribe that. Try again.");
    }
  }

  async function start() {
    if (IS_PUBLIC) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setNote("The mic needs HTTPS. Open the private https:// address (or localhost on the box).");
      setStatus("error");
      return;
    }
    setNote("");
    setTranscript("");
    setIntentLine("");
    try {
      const capture = await import("./voice-capture");
      recording.current = await capture.startRecording(
        (partial) => {
          setTranscript(partial.text);
          setIntentLine(partial.intent.line);
        },
        10_000,
        () => void stop(),
      );
      setStatus("listening");
    } catch {
      setStatus("error");
      setNote("Microphone permission was refused or no mic was found.");
    }
  }

  async function playSample(file: string) {
    if (IS_PUBLIC) return;
    setNote("");
    setStatus("thinking");
    setTranscript("");
    setIntentLine("");
    try {
      const capture = await import("./voice-capture");
      const audio = await (await fetch(file)).blob();
      apply(await capture.transcribe(new Blob([audio], { type: "audio/wav" }), false));
    } catch {
      setStatus("error");
      setNote("The box couldn't transcribe the sample.");
    }
  }

  return (
    <div className="voice-mac" data-status={status} data-app={voiceApp ?? ""}>
      <div className="voice-mac__panel">
        {IS_PUBLIC ? (
          <div className="voice-mac__unavailable" data-testid="voice-unavailable">
            Available on the private version
          </div>
        ) : (
          <>
            <button
              type="button"
              className={`voice-mac__mic${status === "listening" ? " is-on" : ""}`}
              onClick={() => (status === "listening" ? void stop() : void start())}
              disabled={status === "thinking"}
            >
              <span className="voice-mac__mic-dot" />
              {status === "listening" ? "Stop" : status === "thinking" ? "Transcribing…" : "Talk"}
            </button>
            <div className="voice-mac__samples">
              <span>Or send a recorded sample:</span>
              {SAMPLES.map((sample) => (
                <button
                  key={sample.file}
                  type="button"
                  onClick={() => void playSample(sample.file)}
                  disabled={status === "listening" || status === "thinking"}
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="voice-mac__label">Transcript {status === "listening" ? "(live)" : ""}</div>
        <div className="voice-mac__transcript" data-testid="voice-transcript" aria-live="polite">
          {transcript || (IS_PUBLIC ? "—" : "Say something like “open my mail” or “take a payment”.")}
        </div>
        <div className="voice-mac__label">What you want</div>
        <div className="voice-mac__intent" data-testid="voice-intent" aria-live="polite">
          {intentLine || "—"}
        </div>
        {note ? <div className="voice-mac__note">{note}</div> : null}
        {IS_PUBLIC ? null : (
          <p className="voice-mac__fine">
            Audio goes only to this box: whisper.cpp (base.en) runs locally, intent is rule-based, and
            only the drawn Mac moves. Nothing controls a real computer.
          </p>
        )}
      </div>
      <div className="voice-mac__laptop">
        <div className="voice-mac__screen">
          <ComputerDesktop
            screen={SCREEN}
            desk={DEFAULT_DESK}
            text={text}
            voiceApp={voiceApp}
            voiceSeq={seq}
            voiceDetail={detail}
          />
        </div>
        <div className="voice-mac__base" />
      </div>
    </div>
  );
}
