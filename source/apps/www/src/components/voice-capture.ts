/**
 * Private build only: records the mic with MediaRecorder and sends the audio so far to the
 * box's local whisper.cpp endpoint every ~1.5 s. Never uses the Web Speech API.
 */
export type VoiceResult = {
  text: string;
  intent: { app: string | null; apps: string[]; line: string; detail?: string };
  partial: boolean;
  ms: number;
};

export async function transcribe(blob: Blob, partial: boolean): Promise<VoiceResult | null> {
  const response = await fetch(`/api/voice/transcribe${partial ? "?partial=1" : ""}`, {
    method: "POST",
    headers: { "Content-Type": blob.type || "application/octet-stream" },
    body: blob,
  });
  if (response.status === 202) return null;
  if (!response.ok) throw new Error(`transcribe ${response.status}`);
  return (await response.json()) as VoiceResult;
}

export type Recording = { stop: () => Promise<VoiceResult | null> };

export async function startRecording(
  onPartial: (result: VoiceResult) => void,
  maxMs = 10_000,
  onAutoStop?: () => void,
): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  });
  const type = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"].find((t) =>
    MediaRecorder.isTypeSupported(t),
  );
  const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks: Blob[] = [];
  let inFlight = false;
  let stopped = false;
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  recorder.start(500);

  const partialTimer = window.setInterval(async () => {
    if (inFlight || stopped || chunks.length === 0) return;
    inFlight = true;
    try {
      const result = await transcribe(new Blob(chunks, { type: recorder.mimeType }), true);
      if (result && !stopped) onPartial(result);
    } catch {
      // A dropped partial is fine; the final transcript still runs.
    } finally {
      inFlight = false;
    }
  }, 1500);
  const autoStop = window.setTimeout(() => onAutoStop?.(), maxMs);

  return {
    stop: () =>
      new Promise((resolve, reject) => {
        stopped = true;
        window.clearInterval(partialTimer);
        window.clearTimeout(autoStop);
        recorder.onstop = async () => {
          for (const track of stream.getTracks()) track.stop();
          try {
            resolve(chunks.length ? await transcribe(new Blob(chunks, { type: recorder.mimeType }), false) : null);
          } catch (error) {
            reject(error);
          }
        };
        recorder.stop();
      }),
  };
}
