import { useState, useRef, useEffect } from 'react';
import {
  Sparkles, Loader2, ExternalLink, RotateCcw, Copy, X, Cpu, Cloud, Zap, AlertTriangle,
} from 'lucide-react';

// =====================================================================================
// Capability probing
// =====================================================================================
async function probeWebGPU() {
  if (typeof navigator === 'undefined' || !navigator.gpu) return null;
  try {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return null;
    const limits = adapter.limits || {};
    return {
      hasGPU: true,
      maxBuffer: limits.maxBufferSize || 0,
    };
  } catch {
    return null;
  }
}

function deviceTier(gpu) {
  const mem = navigator.deviceMemory || 4;
  const cores = navigator.hardwareConcurrency || 4;
  if (gpu && mem >= 16 && cores >= 8 && gpu.maxBuffer >= 2 * 1024 * 1024 * 1024) return 'strong';
  if (gpu && mem >= 8 && gpu.maxBuffer >= 1 * 1024 * 1024 * 1024) return 'medium';
  if (mem >= 4) return 'weak';
  return 'none';
}

async function probePromptApi() {
  if (typeof self === 'undefined' || !('LanguageModel' in self)) return null;
  try {
    const status = await self.LanguageModel.availability({
      expectedInputs: [{ type: 'text', languages: ['en'] }],
      expectedOutputs: [{ type: 'text', languages: ['en'] }],
    });
    if (status === 'unavailable') return null;
    return { status }; // 'available' | 'downloadable' | 'downloading'
  } catch {
    return null;
  }
}

// =====================================================================================
// Engine candidates — ordered ladder. We try each; first to init wins.
// =====================================================================================
async function buildCandidateLadder() {
  const ladder = [];
  const promptApi = await probePromptApi();
  const gpu = await probeWebGPU();
  const tier = deviceTier(gpu);

  // 1. Chrome Prompt API — preferred when present (instant if status=available, ~1.5GB
  //    download otherwise but managed by the browser, shared across origins).
  if (promptApi) {
    ladder.push({
      id: 'prompt-api',
      label: 'Gemini Nano · built-in',
      icon: 'zap',
      sizeMB: promptApi.status === 'available' ? 0 : 1500,
      make: () => makePromptApiEngine(),
    });
  }

  // 2. WebLLM Llama 3.2 3B — only on strong devices
  if (tier === 'strong') {
    ladder.push({
      id: 'webllm-3b',
      label: 'Llama 3.2 3B · local',
      icon: 'cpu',
      sizeMB: 2300,
      make: () => makeWebLLMEngine({ id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 3B' }),
    });
  }

  // 3. WebLLM Llama 3.2 1B — medium and strong (as smaller fallback)
  if (tier === 'medium' || tier === 'strong') {
    ladder.push({
      id: 'webllm-1b',
      label: 'Llama 3.2 1B · local',
      icon: 'cpu',
      sizeMB: 1000,
      make: () => makeWebLLMEngine({ id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 1B' }),
    });
  }

  // 4. Transformers.js Qwen 2.5 0.5B — WebGPU when present, WASM otherwise. Smaller
  //    download, broader hardware reach (no WebGPU required for the WASM variant).
  if (tier !== 'none') {
    const useGPU = !!gpu;
    ladder.push({
      id: useGPU ? 'transformers-gpu' : 'transformers-wasm',
      label: `Qwen 2.5 0.5B · local${useGPU ? '' : ' (CPU)'}`,
      icon: 'cpu',
      sizeMB: 500,
      make: () => makeTransformersEngine({ device: useGPU ? 'webgpu' : 'wasm' }),
    });
  }

  // 5. Cloud — always-works fallback.
  ladder.push({
    id: 'cloud',
    label: 'Claude Sonnet · cloud',
    icon: 'cloud',
    sizeMB: 0,
    make: () => cloudEngine,
  });

  return ladder;
}

// =====================================================================================
// Shared prompt builder — same brief for all local engines (cloud uses its own briefs)
// =====================================================================================
function buildLocalPrompt(idea, exclude, count) {
  const excludeNote = exclude.length
    ? `\nDo NOT propose any of these (already considered): ${exclude.slice(-80).join(', ')}.`
    : '';
  return `Generate ${count} creative, brandable domain names for: "${idea}".

Mix three styles roughly equally: literal/descriptive (compound real words), invented/brandable (made-up words), and short & punchy (4–7 chars).
Use a variety of TLDs: .com (several), plus .io, .ai, .co, .app, .xyz, .so, .me, .studio.
Rules: 4–14 chars before the TLD. No hyphens, no numbers. Lowercase. Avoid "Get-X", "X-ify", "Try-X" patterns.${excludeNote}

Respond with JSON only, no markdown, no preamble:
{"names":[{"domain":"example.com","rationale":"5–10 word note"}]}`;
}

const LOCAL_SYSTEM = 'You are a creative domain-name generator. You output only valid JSON, with no preamble, markdown, or commentary.';

// =====================================================================================
// Prompt API engine (Chrome built-in / Gemini Nano)
// =====================================================================================
function makePromptApiEngine() {
  let session = null;
  return {
    kind: 'prompt-api',
    label: 'Gemini Nano (built-in)',
    async init({ onProgress, signal } = {}) {
      session = await self.LanguageModel.create({
        initialPrompts: [{ role: 'system', content: LOCAL_SYSTEM }],
        expectedInputs: [{ type: 'text', languages: ['en'] }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
        monitor(m) {
          m.addEventListener('downloadprogress', (e) => {
            onProgress?.({ progress: e.loaded || 0, text: 'Gemini Nano' });
          });
        },
        signal,
      });
    },
    async generateRound(idea, exclude, signal) {
      if (!session) throw new Error('Prompt API engine not initialized');
      // Gemini Nano is small — ask for fewer names per round.
      const userMsg = buildLocalPrompt(idea, exclude, 12);
      const result = await session.prompt(userMsg, { signal });
      return parseNamesJson(result);
    },
    async unload() {
      try { session?.destroy?.(); } catch {}
      session = null;
    },
  };
}

// =====================================================================================
// WebLLM engine
// =====================================================================================
function makeWebLLMEngine(modelChoice) {
  let engine = null;
  return {
    kind: 'webllm',
    label: `${modelChoice.label} (local)`,
    async init({ onProgress } = {}) {
      const mod = await import('https://esm.run/@mlc-ai/web-llm');
      engine = await mod.CreateMLCEngine(modelChoice.id, {
        initProgressCallback: (p) => onProgress?.({ progress: p.progress ?? 0, text: p.text || '' }),
      });
    },
    async generateRound(idea, exclude, signal) {
      if (!engine) throw new Error('WebLLM engine not initialized');
      const userMsg = buildLocalPrompt(idea, exclude, 18);
      const completion = await engine.chat.completions.create({
        messages: [
          { role: 'system', content: LOCAL_SYSTEM },
          { role: 'user', content: userMsg },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.9,
        max_tokens: 1200,
      });
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      return parseNamesJson(completion.choices?.[0]?.message?.content || '');
    },
    async unload() {
      try { await engine?.unload?.(); } catch {}
      engine = null;
    },
  };
}

// =====================================================================================
// Transformers.js engine (ONNX via ORT-Web — WebGPU or WASM)
// =====================================================================================
function makeTransformersEngine({ device }) {
  let pipe = null;
  return {
    kind: 'transformers',
    label: `Qwen 2.5 0.5B (local${device === 'wasm' ? ' · CPU' : ''})`,
    async init({ onProgress } = {}) {
      const mod = await import('https://esm.run/@huggingface/transformers');
      // Track download progress across the model's many shards.
      const shardProgress = new Map();
      pipe = await mod.pipeline('text-generation', 'onnx-community/Qwen2.5-0.5B-Instruct', {
        dtype: 'q4',
        device,
        progress_callback: (p) => {
          if (p.status === 'progress' && p.file) {
            shardProgress.set(p.file, (p.loaded || 0) / (p.total || 1));
            const avg = [...shardProgress.values()].reduce((a, b) => a + b, 0) / shardProgress.size;
            onProgress?.({ progress: avg, text: p.file });
          } else if (p.status === 'ready') {
            onProgress?.({ progress: 1, text: 'ready' });
          }
        },
      });
    },
    async generateRound(idea, exclude, signal) {
      if (!pipe) throw new Error('Transformers engine not initialized');
      const userMsg = buildLocalPrompt(idea, exclude, 12);
      const messages = [
        { role: 'system', content: LOCAL_SYSTEM },
        { role: 'user', content: userMsg },
      ];
      const out = await pipe(messages, {
        max_new_tokens: 900,
        do_sample: true,
        temperature: 0.9,
        top_p: 0.95,
      });
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const text = out?.[0]?.generated_text?.at?.(-1)?.content || '';
      return parseNamesJson(text);
    },
    async unload() {
      try { await pipe?.dispose?.(); } catch {}
      pipe = null;
    },
  };
}

// =====================================================================================
// Cloud engine — Anthropic API, three parallel briefs
// =====================================================================================
const STYLE_BRIEFS = [
  { key: 'literal',   brief: 'Literal & descriptive — say what the product does. Compound real-word combos. Lean .com, .co, .app, .me. Examples: notion.so, calendly.com, plausible.io.' },
  { key: 'brandable', brief: 'Brandable & invented — coined neologisms, portmanteaus, evocative made-up words. Sound-led; pleasing to say. Lean .com, .ai, .io. Examples: figma.com, kinto.so, zapier.com.' },
  { key: 'punchy',    brief: 'Short & punchy / alt-TLD — 4-7 chars before TLD or creative alt-TLD use (.io .ai .so .fyi .studio .club). Memorable, sometimes domain-hack style. Examples: dub.co, cron.so, kit.co.' },
];

async function cloudCallOneBrief(idea, briefDef, exclude, signal) {
  const excludeNote = exclude.length
    ? `\n- Skip these (already considered): ${exclude.slice(-100).join(', ')}`
    : '';
  const prompt = `You generate domain names for a business or product.

The idea: "${idea}"

Brief for THIS batch: ${briefDef.brief}

Universal rules:
- Generate exactly 16 names that fit the brief above
- 4–14 characters before the TLD
- No hyphens, no numbers (unless genuinely creative)
- Easy to spell
- Avoid "Get-X", "X-ify", "X-ly", "Try-X" patterns
- All lowercase${excludeNote}

Respond with ONLY valid JSON, no markdown fences, no preamble:
{"names":[{"domain":"example.com","rationale":"5–10 word note"}]}`;

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1200,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal,
  });
  if (!response.ok) throw new Error(`Generation failed (${response.status})`);
  const data = await response.json();
  const text = data.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return parseNamesJson(text).map((n) => ({ ...n, style: briefDef.key }));
}

const cloudEngine = {
  kind: 'cloud',
  label: 'Claude Sonnet (cloud)',
  async init() { /* no-op */ },
  async generateRound(idea, exclude, signal) {
    const results = await Promise.all(
      STYLE_BRIEFS.map((b) =>
        cloudCallOneBrief(idea, b, exclude, signal).catch((e) => {
          if (e.name === 'AbortError') throw e;
          return [];
        })
      )
    );
    const seen = new Set();
    const pool = [];
    for (const list of results) {
      for (const n of list) {
        if (!seen.has(n.domain)) { seen.add(n.domain); pool.push(n); }
      }
    }
    return pool;
  },
  async unload() { /* no-op */ },
};

// =====================================================================================
// Tolerant JSON parser
// =====================================================================================
function parseNamesJson(text) {
  let clean = String(text || '').replace(/```json|```/gi, '').trim();
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start >= 0 && end > start) clean = clean.slice(start, end + 1);
  try {
    const parsed = JSON.parse(clean);
    return (parsed.names || [])
      .map((n) => ({
        domain: String(n.domain || '').toLowerCase().trim()
          .replace(/^https?:\/\//, '')
          .replace(/\/+$/, ''),
        rationale: n.rationale || '',
      }))
      .filter((n) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z]{2,})+$/.test(n.domain));
  } catch {
    return [];
  }
}

// =====================================================================================
// DNS availability check
// =====================================================================================
async function checkAvailability(domain, signal) {
  try {
    const res = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=NS`, { signal });
    const data = await res.json();
    if (data.Status === 3) return 'available';
    if (data.Status === 0 && Array.isArray(data.Answer) && data.Answer.length > 0) return 'taken';

    const res2 = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=SOA`, { signal });
    const data2 = await res2.json();
    if (data2.Status === 3) return 'available';
    if (data2.Status === 0 && ((data2.Answer && data2.Answer.length) || (data2.Authority && data2.Authority.length))) return 'taken';
    return 'unknown';
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    return 'error';
  }
}

const TARGET_AVAILABLE = 10;

// =====================================================================================
// Component
// =====================================================================================
export default function DomainDivining() {
  const [idea, setIdea] = useState('');
  const [phase, setPhase] = useState('idle');
  const [available, setAvailable] = useState([]);
  const [progress, setProgress] = useState({ checked: 0, total: 0 });
  const [round, setRound] = useState(0);
  const [error, setError] = useState(null);
  const [copiedDomain, setCopiedDomain] = useState(null);

  // Engine state
  const [ladder, setLadder] = useState([]);            // ordered candidate list
  const [engineState, setEngineState] = useState('detecting'); // detecting | pending | loading | ready
  const [engineLabel, setEngineLabel] = useState('Detecting…');
  const [engineIcon, setEngineIcon] = useState('cpu');
  const [downloadProgress, setDownloadProgress] = useState(null);
  const engineRef = useRef(null);
  const seenRef = useRef(new Set());
  const cancelRef = useRef(false);
  const abortRef = useRef(null);

  const isWorking = phase === 'generating' || phase === 'checking' || engineState === 'loading';

  // -------------------- Detection on mount --------------------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const built = await buildCandidateLadder();
      if (cancelled) return;
      setLadder(built);
      const top = built[0];
      if (top) {
        setEngineLabel(top.id === 'cloud' ? top.label : `${top.label} · ready to load`);
        setEngineIcon(top.icon);
        setEngineState(top.id === 'cloud' ? 'ready' : 'pending');
        if (top.id === 'cloud') engineRef.current = cloudEngine;
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // -------------------- Walk the ladder until something inits --------------------
  const ensureEngine = async () => {
    if (engineRef.current) return engineRef.current;
    setError(null);
    for (const candidate of ladder) {
      setEngineState('loading');
      setEngineLabel(`Loading ${candidate.label}…`);
      setEngineIcon(candidate.icon);
      setDownloadProgress(null);
      try {
        const eng = candidate.make();
        await eng.init({
          onProgress: (p) => setDownloadProgress(p),
        });
        engineRef.current = eng;
        setEngineState('ready');
        setEngineLabel(eng.label);
        setDownloadProgress(null);
        return eng;
      } catch (e) {
        console.warn(`Engine "${candidate.id}" failed to init, trying next:`, e);
        // continue down the ladder
      }
    }
    // Should never reach here since cloud is always last and never fails to init,
    // but just in case:
    engineRef.current = cloudEngine;
    setEngineState('ready');
    setEngineLabel(cloudEngine.label);
    setEngineIcon('cloud');
    return cloudEngine;
  };

  // -------------------- Round + loop logic --------------------
  const runOneBatch = async (engine, currentIdea, signal) => {
    setPhase('generating');
    setProgress({ checked: 0, total: 0 });

    const pool = await engine.generateRound(currentIdea, Array.from(seenRef.current), signal);
    if (cancelRef.current) return 0;

    const fresh = pool.filter((n) => !seenRef.current.has(n.domain));
    fresh.forEach((n) => seenRef.current.add(n.domain));
    if (fresh.length === 0) return 0;

    setProgress({ checked: 0, total: fresh.length });
    setPhase('checking');

    let foundThisBatch = 0;
    await Promise.all(
      fresh.map(async (n) => {
        try {
          const status = await checkAvailability(n.domain, signal);
          setProgress((p) => ({ ...p, checked: p.checked + 1 }));
          if (status === 'available') {
            foundThisBatch++;
            setAvailable((prev) => [...prev, n]);
          }
        } catch (e) {
          if (e.name !== 'AbortError') setProgress((p) => ({ ...p, checked: p.checked + 1 }));
        }
      })
    );
    return foundThisBatch;
  };

  const runUntilFilled = async (engine, currentIdea) => {
    setError(null);
    cancelRef.current = false;
    abortRef.current = new AbortController();
    const signal = abortRef.current.signal;

    let totalFound = 0;
    let consecutiveDry = 0;

    try {
      while (!cancelRef.current && totalFound < TARGET_AVAILABLE) {
        setRound((r) => r + 1);
        const found = await runOneBatch(engine, currentIdea, signal);
        if (cancelRef.current) break;
        totalFound += found;
        if (found === 0) {
          consecutiveDry++;
          if (consecutiveDry >= 3) {
            setError('The generator is recycling names. Try refining your description for a fresh angle.');
            break;
          }
        } else consecutiveDry = 0;
      }
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message || 'Something went wrong. Try again?');
    } finally {
      setPhase('done');
    }
  };

  const handleStart = async () => {
    if (!idea.trim() || isWorking) return;
    seenRef.current = new Set();
    setAvailable([]);
    setRound(0);
    const engine = await ensureEngine();
    if (!engine) return;
    runUntilFilled(engine, idea.trim());
  };

  const handleMore = async () => {
    if (!idea.trim() || isWorking) return;
    setError(null);
    cancelRef.current = false;
    abortRef.current = new AbortController();
    const engine = engineRef.current || cloudEngine;
    try {
      setRound((r) => r + 1);
      await runOneBatch(engine, idea.trim(), abortRef.current.signal);
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message || 'Something went wrong. Try again?');
    } finally {
      setPhase('done');
    }
  };

  const handleCancel = () => {
    cancelRef.current = true;
    abortRef.current?.abort();
  };

  const handleReset = () => {
    cancelRef.current = true;
    abortRef.current?.abort();
    setIdea('');
    setAvailable([]);
    setError(null);
    setPhase('idle');
    setProgress({ checked: 0, total: 0 });
    setRound(0);
    seenRef.current = new Set();
  };

  const handleCopy = (domain) => {
    navigator.clipboard?.writeText(domain);
    setCopiedDomain(domain);
    setTimeout(() => setCopiedDomain((c) => (c === domain ? null : c)), 1400);
  };

  const examplePrompts = [
    'a meditation app for new parents that times exercises to the baby nap',
    'an indie newsletter about lesser-known European trains',
    'a marketplace for handmade ceramic mugs from small studios',
  ];

  const statusLine = (() => {
    if (engineState === 'loading') {
      const pct = Math.round((downloadProgress?.progress || 0) * 100);
      return `Setting up — ${pct}% · ${downloadProgress?.text || 'preparing…'}`;
    }
    if (phase === 'generating') {
      return available.length > 0
        ? `Need a few more — generating round ${round}…`
        : `Generating candidates${round > 1 ? ` — round ${round}` : '…'}`;
    }
    if (phase === 'checking') {
      const { checked, total } = progress;
      return `Checking — ${checked}/${total} this round · ${available.length} of ${TARGET_AVAILABLE} found`;
    }
    if (phase === 'done' && available.length === 0) return 'Came up empty. Try a different angle, or run it again.';
    if (phase === 'done' && available.length < TARGET_AVAILABLE) return `Stopped at ${available.length}. Tap "find more" to keep digging.`;
    return null;
  })();

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..900;1,9..144,300..900&family=JetBrains+Mono:wght@400;500;600&display=swap');
        .ff-serif { font-family: 'Fraunces', Georgia, 'Times New Roman', serif; font-optical-sizing: auto; }
        .ff-mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
        .row-enter { animation: fadeIn 0.4s ease-out both; }
        .paper {
          background-color: #f4ede1;
          background-image:
            radial-gradient(1200px 500px at 90% -10%, rgba(193,67,42,0.06), transparent 60%),
            radial-gradient(800px 400px at -10% 110%, rgba(45,106,79,0.05), transparent 60%);
        }
        .ink-underline {
          background-image: linear-gradient(transparent calc(100% - 2px), #1a1612 2px);
          background-size: 100% 100%;
          background-repeat: no-repeat;
          padding-bottom: 2px;
        }
        @keyframes blink { 0%, 50% { opacity: 1; } 51%, 100% { opacity: 0.2; } }
        .live-dot { animation: blink 1s ease-in-out infinite; }
      `}</style>

      <div className="paper min-h-screen w-full" style={{ color: '#1a1612' }}>
        <div className="max-w-3xl mx-auto px-6 py-12 md:py-20">

          <header className="mb-12">
            <div className="flex items-center gap-2 mb-5 ff-mono text-[10px] uppercase tracking-[0.3em] text-stone-500">
              <Sparkles size={12} />
              <span>domain divining</span>
              <span className="flex-1 h-px ml-3" style={{ backgroundColor: '#1a1612', opacity: 0.15 }}></span>
              <EngineBadge state={engineState} label={engineLabel} icon={engineIcon} progress={downloadProgress} />
            </div>
            <h1 className="ff-serif text-5xl md:text-7xl leading-[0.95] tracking-tight" style={{ fontWeight: 350 }}>
              Names you<br />
              <em className="italic" style={{ fontWeight: 300 }}>can actually buy.</em>
            </h1>
            <p className="ff-serif text-lg md:text-xl text-stone-600 mt-6 max-w-xl leading-snug">
              Tell us what you're building. We'll pick the best model your machine can run —
              browser-native if available, otherwise local, otherwise cloud — and only show you names that aren't already spoken for.
            </p>
          </header>

          <div className="mb-10">
            <label className="block ff-mono text-[10px] uppercase tracking-[0.3em] text-stone-500 mb-3">
              What are you building?
            </label>
            <textarea
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder="A meditation app for new parents that pairs a 5-minute exercise with the baby's nap timer…"
              rows={3}
              className="w-full bg-transparent border-0 border-b-2 px-0 py-3 ff-serif text-xl md:text-2xl placeholder:text-stone-400 focus:outline-none resize-none transition-colors"
              style={{ borderColor: '#1a1612' }}
              disabled={isWorking}
              onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') handleStart(); }}
            />

            {!idea && available.length === 0 && phase === 'idle' && (
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="ff-mono text-[10px] uppercase tracking-[0.25em] text-stone-400 self-center mr-1">try</span>
                {examplePrompts.map((ex) => (
                  <button
                    key={ex}
                    onClick={() => setIdea(ex)}
                    className="ff-serif italic text-sm text-stone-500 hover:text-stone-900 transition-colors text-left"
                  >
                    "{ex.length > 48 ? ex.slice(0, 48) + '…' : ex}"
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between mt-6 gap-4 flex-wrap">
              {isWorking ? (
                <button
                  onClick={handleCancel}
                  className="group inline-flex items-center gap-3 px-6 py-3 ff-mono text-sm uppercase tracking-[0.2em] transition-all hover:-translate-y-0.5 shadow-[4px_4px_0_0_#1a1612]"
                  style={{ backgroundColor: '#1a1612', color: '#f4ede1' }}
                >
                  <span className="relative flex items-center justify-center w-4 h-4">
                    <Loader2 size={16} className="animate-spin opacity-60 absolute" />
                    <X size={11} strokeWidth={3} className="absolute" />
                  </span>
                  Cancel
                </button>
              ) : (
                <button
                  onClick={handleStart}
                  disabled={!idea.trim() || engineState === 'detecting'}
                  className="group inline-flex items-center gap-3 px-6 py-3 ff-mono text-sm uppercase tracking-[0.2em] text-white transition-all hover:-translate-y-0.5 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:translate-y-0 shadow-[4px_4px_0_0_#1a1612]"
                  style={{ backgroundColor: '#c1432a' }}
                >
                  Find available names
                  <span className="inline-block transition-transform group-hover:translate-x-1">→</span>
                </button>
              )}
              {(available.length > 0 || phase === 'done') && !isWorking && (
                <button
                  onClick={handleReset}
                  className="inline-flex items-center gap-2 ff-mono text-[10px] uppercase tracking-[0.25em] text-stone-500 hover:text-stone-900 transition-colors"
                >
                  <RotateCcw size={12} /> start over
                </button>
              )}
            </div>

            {error && (
              <div className="mt-4 p-3 ff-serif italic text-sm flex items-start gap-2" style={{ backgroundColor: '#f7e3dc', color: '#7a2418' }}>
                <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {statusLine && (
            <div className="mb-6 ff-mono text-[11px] uppercase tracking-[0.25em] text-stone-500 flex items-center gap-2">
              {(isWorking || engineState === 'loading') && (
                <span className="live-dot inline-block w-1.5 h-1.5 rounded-full" style={{ backgroundColor: '#2d6a4f' }}></span>
              )}
              {statusLine}
            </div>
          )}

          {available.length > 0 && (
            <section>
              <div className="flex items-baseline justify-between mb-4 pb-3 gap-4 flex-wrap" style={{ borderBottom: '1px solid rgba(26,22,18,0.2)' }}>
                <h2 className="ff-serif text-2xl italic" style={{ fontWeight: 350 }}>
                  Available
                  <span className="ml-3 ff-mono text-[10px] not-italic uppercase tracking-[0.25em]" style={{ color: '#2d6a4f' }}>
                    {available.length} {available.length === 1 ? 'name' : 'names'}
                  </span>
                </h2>
              </div>

              <ul>
                {available.map((r, i) => (
                  <li
                    key={r.domain}
                    className="row-enter py-5 flex flex-col md:flex-row md:items-start gap-3 md:gap-6"
                    style={{ animationDelay: `${Math.min(i, 8) * 35}ms`, borderBottom: '1px solid rgba(26,22,18,0.12)' }}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 flex-wrap">
                        <button
                          onClick={() => handleCopy(r.domain)}
                          className="ff-mono text-lg md:text-xl font-medium break-all text-left hover:opacity-70 transition-opacity"
                          title="Copy domain"
                        >
                          {r.domain}
                        </button>
                        {copiedDomain === r.domain && (
                          <span className="ff-mono text-[10px] uppercase tracking-[0.25em] text-stone-500">copied</span>
                        )}
                      </div>
                      {r.rationale && (
                        <p className="ff-serif italic text-stone-500 mt-1 text-sm md:text-base leading-snug">
                          {r.rationale}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-4 shrink-0 md:pt-1.5">
                      <button
                        onClick={() => handleCopy(r.domain)}
                        className="inline-flex items-center gap-1.5 ff-mono text-[10px] uppercase tracking-[0.25em] text-stone-400 hover:text-stone-900 transition-colors"
                        aria-label="Copy"
                      >
                        <Copy size={11} />
                      </button>
                      <a
                        href={`https://www.namecheap.com/domains/registration/results/?domain=${encodeURIComponent(r.domain)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 ff-mono text-[10px] uppercase tracking-[0.25em] hover:opacity-70 transition-opacity"
                        style={{ color: '#c1432a' }}
                      >
                        <span className="ink-underline">register</span>
                        <ExternalLink size={11} />
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {phase === 'done' && available.length > 0 && (
            <div className="mt-10 flex justify-center">
              <button
                onClick={handleMore}
                disabled={isWorking}
                className="group inline-flex items-center gap-2 px-5 py-2.5 ff-mono text-[11px] uppercase tracking-[0.25em] border-2 transition-all hover:-translate-y-0.5"
                style={{ borderColor: '#1a1612', color: '#1a1612' }}
              >
                <Sparkles size={13} /> Find more names
              </button>
            </div>
          )}

          {available.length > 0 && (
            <p className="mt-12 pt-6 ff-mono text-[10px] uppercase tracking-[0.25em] text-stone-400 leading-relaxed" style={{ borderTop: '1px solid rgba(26,22,18,0.15)' }}>
              availability inferred from public dns. confirm at the registrar before purchase —
              a domain can occasionally be registered without active nameservers.
            </p>
          )}
        </div>
      </div>
    </>
  );
}

function EngineBadge({ state, label, icon, progress }) {
  const Icon = icon === 'zap' ? Zap : icon === 'cloud' ? Cloud : Cpu;
  const dim = state === 'detecting' || state === 'pending';
  return (
    <span
      className="inline-flex items-center gap-1.5 ff-mono text-[9px] uppercase tracking-[0.25em]"
      style={{ color: dim ? '#a8a092' : '#1a1612', opacity: dim ? 0.7 : 1 }}
      title={label}
    >
      <Icon size={11} />
      <span className="hidden sm:inline">{label}</span>
      {state === 'loading' && progress && (
        <span className="ml-1">{Math.round((progress.progress || 0) * 100)}%</span>
      )}
    </span>
  );
}
