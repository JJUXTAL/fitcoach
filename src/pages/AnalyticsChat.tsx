import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, RotateCcw, Sparkles } from "lucide-react";
import { askChat, chatStatus, retryChat, useChatMessages } from "../lib/chat";
import { useSettings, updateSettings } from "../lib/settings";
import { useSyncStatus } from "../lib/sync";
import { Markdown } from "../components/Markdown";
import { CopyForAI } from "../components/CopyForAI";
import { Button, Card, Empty } from "../components/ui";
import { fmtTime } from "../lib/format";

const SUGGESTIONS = [
  "Wie hat sich meine Fitness in den letzten 8 Wochen entwickelt?",
  "Vergleiche meine Rad-Kilometer dieses Jahr mit dem letzten Jahr.",
  "Wie hängen bei mir Schlaf, HRV und Ruhepuls zusammen?",
  "War meine letzte Trainingswoche zu hart?",
];

export function AnalyticsChat() {
  const s = useSettings();
  const sync = useSyncStatus();
  const messages = useChatMessages();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [minH, setMinH] = useState<number | undefined>();

  // Chat füllt den sichtbaren Bereich bis zur Menüleiste, damit das Eingabefeld immer unten sitzt
  useLayoutEffect(() => {
    const el = wrapRef.current;
    const main = el?.closest("main");
    if (!el || !main) return;
    const measure = () => {
      const top =
        el.getBoundingClientRect().top -
        main.getBoundingClientRect().top +
        main.scrollTop;
      setMinH(Math.max(0, main.clientHeight - top));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    return () => ro.disconnect();
  });

  useEffect(() => {
    if (!sync.session || !s.aiEnabled) return;
    chatStatus()
      .then(setConfigured)
      .catch(() => setConfigured(null));
  }, [sync.session, s.aiEnabled]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages?.length, busy]);

  if (!sync.session || !s.aiEnabled) {
    return (
      <div className="space-y-3">
        <CopyForAI />
        {!sync.session ? (
          <Empty
            icon={<Sparkles size={28} />}
            title="Chat in der App"
            text="Der eingebaute Chat läuft über deinen FitCoach-Server. Melde dich dafür unter Einstellungen → Synchronisation an."
          />
        ) : (
          <Empty
            icon={<Sparkles size={28} />}
            title="Chat in der App (optional)"
            text="Fragen direkt hier stellen: Die Antworten kommen von Claude über die Claude API. Das braucht einen eigenen API-Schlüssel und kostet pro Frage einige Cent."
            action={
              <Button
                variant="secondary"
                onClick={() => updateSettings({ aiEnabled: true })}
              >
                Chat in der App einschalten
              </Button>
            }
          />
        )}
      </div>
    );
  }

  const send = async (q: string) => {
    if (!q.trim() || busy) return;
    setBusy(true);
    setError(null);
    setText("");
    try {
      await askChat(q, s);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const retry = async () => {
    setBusy(true);
    setError(null);
    try {
      await retryChat(s);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const list = messages ?? [];
  const unanswered =
    !busy && list.length > 0 && list[list.length - 1].role === "user";

  return (
    <div
      ref={wrapRef}
      className="-mb-8 flex flex-col"
      style={{ minHeight: minH }}
    >
      <div className="flex-1 space-y-3 pb-3">
        {list.length === 0 && <CopyForAI />}
        {configured === false && (
          <Card className="text-sm text-ink2">
            <p className="font-semibold text-ink">Noch nicht eingerichtet</p>
            <p className="mt-1">
              Auf dem Server fehlt <code>ANTHROPIC_API_KEY</code> (Coolify → Umgebungsvariablen). Den
              Schlüssel erzeugst du in der Claude Console (console.anthropic.com
              → API Keys). Er wird nach Nutzung abgerechnet und ist nicht Teil
              des Claude-Pro-Abos.
            </p>
          </Card>
        )}

        {list.length === 0 && !busy && (
          <div className="space-y-2">
            <p className="px-1 text-[13px] text-ink3">Frag zum Beispiel:</p>
            {SUGGESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => send(q)}
                className="block w-full rounded-2xl bg-card px-4 py-3 text-left text-[15px] text-ink active:opacity-70"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {list.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent px-3.5 py-2 text-[15px] text-white">
                {m.content}
              </div>
            </div>
          ) : (
            <div
              key={m.id}
              className="max-w-[95%] rounded-2xl rounded-bl-md bg-card px-3.5 py-2.5 text-[15px] text-ink"
            >
              <Markdown text={m.content} />
              <p className="mt-1.5 text-[11px] text-ink3">{fmtTime(m.at)}</p>
            </div>
          ),
        )}

        {busy && (
          <div className="inline-flex items-center gap-2 rounded-2xl bg-card px-3.5 py-2.5 text-[15px] text-ink2">
            <Sparkles size={16} className="animate-pulse text-accent" />{" "}
            Analysiere deine Daten …
          </div>
        )}

        {error && <p className="px-1 text-sm text-red-500">{error}</p>}
        {unanswered && (
          <Button variant="secondary" onClick={retry}>
            <RotateCcw size={16} /> Erneut senden
          </Button>
        )}

        <div ref={endRef} />
      </div>

      <div className="sticky bottom-0 z-10 -mx-4 bg-bg px-4 pb-2 pt-1">
        <form
          className="flex items-end gap-2 rounded-2xl bg-card p-2 shadow-[0_2px_12px_rgba(0,0,0,0.08)]"
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
        >
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                window.matchMedia("(pointer: fine)").matches
              ) {
                e.preventDefault();
                send(text);
              }
            }}
            rows={1}
            placeholder="Frage zu deinen Daten …"
            className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-[16px] text-ink outline-none placeholder:text-ink3"
          />
          <button
            type="submit"
            aria-label="Senden"
            disabled={busy || !text.trim()}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-white disabled:opacity-40"
          >
            <ArrowUp size={20} />
          </button>
        </form>
      </div>
    </div>
  );
}
