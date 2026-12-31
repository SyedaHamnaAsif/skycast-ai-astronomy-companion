import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Loader2, Trash2 } from 'lucide-react';
import type {
  CelestialEvent,
  SkyTonightData,
  UserPreferences,
  WeatherData,
} from '../types/skycast';
import { StarfieldCanvas } from './StarfieldCanvas';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestampIso: string;
}

interface AssistantViewProps {
  prefs: UserPreferences;
  skyTonight: SkyTonightData;
  weather: WeatherData | null;
  events: CelestialEvent[];
  savedEventIds: Set<string>;
  initialPrompt: string | null;
  onConsumeInitialPrompt: () => void;
}

function SafeMessageText({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/).filter(Boolean);
  return (
    <div className="space-y-4 text-[15px] leading-[1.8]">
      {blocks.map((block, idx) => {
        const lines = block.split('\n');
        const isList = lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l));
        if (isList) {
          return (
            <ul key={idx} className="list-disc pl-5 space-y-1.5 text-[#D8DDE9]">
              {lines.map((l, li) => (
                <li key={li}>{l.replace(/^\s*([-*•]|\d+\.)\s+/, '').replace(/\*\*/g, '')}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={idx} className="whitespace-pre-wrap">
            {block.replace(/\*\*/g, '')}
          </p>
        );
      })}
    </div>
  );
}

export function AssistantView({
  prefs,
  skyTonight,
  weather,
  events,
  savedEventIds,
  initialPrompt,
  onConsumeInitialPrompt,
}: AssistantViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [slowResponse, setSlowResponse] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const autoSentRef = useRef(false);

  const suggestedPrompts = [
    'What is that bright dot?',
    'When should I go outside?',
    'What can I see without a telescope?',
    'Is the Moon out tonight?',
  ];

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed) {
      setError('Please type a question about the sky before sending.');
      return;
    }
    if (loading) return;

    const historySnapshot = messages.slice(-4).map((m) => ({
      role: m.role,
      text: m.text.slice(0, 600),
    }));

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestampIso: new Date().toISOString(),
    };
    const assistantMsgId = `a-${Date.now() + 1}`;

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setSlowResponse(false);
    setError(null);

    const slowTimer = window.setTimeout(() => setSlowResponse(true), 6000);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 25000);

    let streamedText = '';
    let bubbleAdded = false;

    try {
      // Minimal context: only what's needed to answer tonight's sky questions
      const contextPayload = {
        city: prefs.locationName,
        skyTonight: {
          moonPhaseName: skyTonight.moonPhaseName,
          moonIlluminationPct: skyTonight.moonIlluminationPct,
          sunsetIso: skyTonight.sunsetIso,
          moonriseIso: skyTonight.moonriseIso,
          moonsetIso: skyTonight.moonsetIso,
          planets: skyTonight.visiblePlanets.slice(0, 5).map((p) => ({
            name: p.name,
            isUpNow: p.isUpNow,
            whereToLook: p.isUpNow
              ? `${p.altitudeDeg > 45 ? 'high' : p.altitudeDeg > 18 ? 'mid-sky' : 'low'} in the ${p.compass}`
              : 'below the horizon',
          })),
        },
        weather:
          weather?.available && weather.current
            ? {
                available: true,
                cloudCover: weather.current.cloudCover,
                temperatureC: weather.current.temperatureC,
              }
            : { available: false },
        upcomingEvents: events.slice(0, 5).map((e) => ({
          name: e.name,
          dateIso: e.dateIso,
          visibilityStatus: e.visibilityStatus,
        })),
      };

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: trimmed,
          explanationLevel: prefs.explanationLevel,
          history: historySnapshot,
          context: contextPayload,
        }),
      });

      const contentType = res.headers.get('content-type') ?? '';
      if (!res.ok && !contentType.includes('text/event-stream')) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Could not get an answer right now.');
      }

      if (contentType.includes('text/event-stream') && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        const appendDelta = (delta: string) => {
          streamedText += delta;
          if (!bubbleAdded) {
            bubbleAdded = true;
            setSlowResponse(false);
            window.clearTimeout(slowTimer);
            setMessages((prev) => [
              ...prev,
              {
                id: assistantMsgId,
                role: 'assistant',
                text: streamedText,
                timestampIso: new Date().toISOString(),
              },
            ]);
          } else {
            const snapshot = streamedText;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantMsgId ? { ...m, text: snapshot } : m))
            );
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const payloadStr = line.slice(5).trim();
            if (!payloadStr) continue;
            const evt = JSON.parse(payloadStr) as {
              delta?: string;
              done?: boolean;
              error?: string;
            };
            if (evt.error) {
              throw new Error(evt.error);
            }
            if (evt.delta) {
              appendDelta(evt.delta);
            }
          }
        }

        if (!streamedText.trim()) {
          throw new Error('Ask AI sent back an empty reply. Please try again.');
        }
      } else {
        const data = (await res.json()) as { reply?: string; error?: string };
        if (!res.ok || !data.reply) {
          throw new Error(data.error || 'Could not get an answer right now.');
        }
        setMessages((prev) => [
          ...prev,
          {
            id: assistantMsgId,
            role: 'assistant',
            text: data.reply!,
            timestampIso: new Date().toISOString(),
          },
        ]);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setError('That took too long to answer. Please check your connection and ask again.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to reach Ask AI right now.');
      }
    } finally {
      window.clearTimeout(slowTimer);
      window.clearTimeout(timeoutId);
      setSlowResponse(false);
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialPrompt && !autoSentRef.current) {
      autoSentRef.current = true;
      onConsumeInitialPrompt();
      void sendMessage(initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  return (
    <div className="relative min-h-[calc(100vh-64px)] flex flex-col">
      <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-35" density={50} />

      <div className="relative z-10 flex-1 max-w-[820px] w-full mx-auto px-5 md:px-10 pt-10 md:pt-16 pb-10 flex flex-col">
        {messages.length === 0 ? (
          <div className="flex-1 flex flex-col justify-center space-y-10 py-6">
            <div className="space-y-4">
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#B8B3E6]">
                Ask AI · {prefs.locationName}
              </p>
              <h1 className="font-serif text-4xl sm:text-5xl md:text-6xl text-white leading-[1.06]">
                Ask anything about tonight’s sky
              </h1>
              <p className="text-base md:text-lg text-[#B2B9CC] max-w-[54ch] leading-relaxed">
                Short, plain-language answers based on what is actually above your city right now.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {suggestedPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="text-left px-5 min-h-[56px] rounded-2xl bg-[#0A0F1A] hover:bg-[#11182A] border border-white/[0.14] hover:border-[#D4AF6A] flex items-center justify-between gap-3 text-base font-medium text-white transition-colors group"
                >
                  <span>{prompt}</span>
                  <ArrowRight className="w-4 h-4 text-[#D4AF6A] shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex-1 space-y-10 pb-12">
            <div className="flex items-center justify-between gap-4 pb-5 border-b border-white/[0.08]">
              <p className="text-sm font-medium text-[#B8B3E6]">
                Ask AI · {prefs.locationName}
              </p>
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-2 text-sm text-[#B2B9CC] hover:text-white"
              >
                <Trash2 className="w-4 h-4" />
                Start over
              </button>
            </div>

            <div className="space-y-8">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={
                    msg.role === 'user'
                      ? 'pl-5 border-l-2 border-[#D4AF6A] text-white font-serif text-2xl leading-snug'
                      : 'bg-[#0A0F1A] border border-white/[0.1] rounded-2xl p-6 text-[#E6EAF4] space-y-2'
                  }
                >
                  {msg.role === 'assistant' ? (
                    <p className="text-xs font-medium uppercase tracking-[0.16em] text-[#B8B3E6]">
                      SKYCAST Guide
                    </p>
                  ) : null}
                  {msg.role === 'user' ? (
                    <p>{msg.text}</p>
                  ) : (
                    <SafeMessageText text={msg.text} />
                  )}
                </div>
              ))}

              {loading && messages[messages.length - 1]?.role !== 'assistant' ? (
                <div className="inline-flex items-center gap-2.5 text-base text-[#B2B9CC]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#D4AF6A]" />
                  <span>
                    {slowResponse
                      ? 'Still thinking — this is taking a moment longer than usual…'
                      : 'Checking tonight’s sky…'}
                  </span>
                </div>
              ) : null}

              {error ? (
                <p className="text-sm text-[#F0CC83] bg-[#D4AF6A]/10 border border-[#D4AF6A]/30 rounded-xl px-4 py-3">
                  {error}
                </p>
              ) : null}
              <div ref={bottomRef} />
            </div>
          </div>
        )}

        {messages.length === 0 && error ? (
          <p className="mb-3 text-sm text-[#F0CC83] bg-[#D4AF6A]/10 border border-[#D4AF6A]/30 rounded-xl px-4 py-3">
            {error}
          </p>
        ) : null}

        {/* Friendly Prompt Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="mt-auto pt-5 border-t border-white/[0.12]"
        >
          <div className="flex items-end gap-3 bg-[#0A0F1A] border border-white/[0.16] focus-within:border-[#D4AF6A] rounded-2xl p-3 pl-4">
            <textarea
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(input);
                }
              }}
              rows={2}
              maxLength={2000}
              placeholder="Ask in your own words — e.g. What is that bright star next to the Moon?"
              className="flex-1 bg-transparent text-base text-white placeholder:text-[#778096] outline-none resize-none leading-relaxed"
            />
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-6 min-h-[46px] rounded-full bg-[#F2F4F8] hover:bg-white text-[#05070B] text-sm font-semibold shrink-0 transition-colors disabled:opacity-35"
            >
              Ask
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
