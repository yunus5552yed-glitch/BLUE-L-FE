import React, { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSearch,
  FileSpreadsheet,
  Layers,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { buildAiSiteContext } from '../lib/seedData';
import { DashboardState, SITE_MAP, SiteFilter } from '../lib/types';
import { CollapsibleSection } from './CollapsibleSection';

interface GeminiWorkshopSectionProps {
  state: DashboardState;
  activeSite: SiteFilter;
  isOpen: boolean;
  onToggle: () => void;
  onCopyText: (text: string) => Promise<boolean>;
}

type WorkshopTab = 'chat' | 'docs' | 'voice' | 'research' | 'layers';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  model?: string;
}

interface EditableSvgLayer {
  id: string;
  name: string;
  visible: boolean;
  accentColor: string;
}

interface EditableSvgText {
  index: number;
  text: string;
}

function pcmFloatToBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToPcmFloat(base64: string): Float32Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

export const GeminiWorkshopSection: React.FC<GeminiWorkshopSectionProps> = ({
  state,
  activeSite,
  isOpen,
  onToggle,
  onCopyText,
}) => {
  const [activeTab, setActiveTab] = useState<WorkshopTab>('chat');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Tab 1: Chat & Quick Actions
  const [chatModel, setChatModel] = useState<'gemini-2.5-flash' | 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'>('gemini-2.5-flash');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [rawNoteInput, setRawNoteInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Tab 2: Document Analysis
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docPrompt, setDocPrompt] = useState(
    'Bu belgedeki kritik teknik noktaları, metraj/malzeme kalemlerini ve şantiye aksiyon maddelerini özetle.'
  );
  const [docResult, setDocResult] = useState<string | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  // Tab 3: Live Voice (gemini-4-live)
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string>('Hazır');
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceTranscripts, setVoiceTranscripts] = useState<Array<{ id: string; speaker: 'Sen' | 'Asistan'; text: string }>>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const mutedRef = useRef<boolean>(false);

  // Tab 4: Web-Grounded Technical Research
  const [researchQuery, setResearchQuery] = useState(
    'Prime Ofis mekanik tesisatta 6-8 bar basınç testi, EPDM akustik yalıtım ve ıslak hacim su yalıtımı için Türkiye TS standartları ve şantiye kontrol kriterleri'
  );
  const [researchResult, setResearchResult] = useState<{
    report: string;
    sources: Array<{ url: string; title: string }>;
  } | null>(null);
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);

  // Tab 5: Editable Layered SVG
  const [layerPrompt, setLayerPrompt] = useState(
    'Prime Ofis Kat 2 Koridor Kollektör (KOL-2A / KOL-2B) ve BB-1..BB-12 tesisat kontrol akış şeması (lacivert, beyaz, altın tema)'
  );
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [svgLayers, setSvgLayers] = useState<EditableSvgLayer[]>([]);
  const [svgTexts, setSvgTexts] = useState<EditableSvgText[]>([]);
  const [layerLoading, setLayerLoading] = useState(false);
  const [layerError, setLayerError] = useState<string | null>(null);
  const svgContainerRef = useRef<HTMLDivElement | null>(null);

  const liveSiteContext = useMemo(
    () => buildAiSiteContext(state, activeSite),
    [state, activeSite]
  );

  useEffect(() => {
    mutedRef.current = voiceMuted;
  }, [voiceMuted]);

  const stopVoiceSession = () => {
    try {
      wsRef.current?.close();
    } catch {
      // ignore
    }
    wsRef.current = null;

    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;

    try {
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
    mediaStreamRef.current = null;

    activeSourcesRef.current.forEach((s) => {
      try {
        s.stop();
      } catch {
        // ignore
      }
    });
    activeSourcesRef.current = [];
    nextStartTimeRef.current = 0;

    try {
      void inputCtxRef.current?.close();
    } catch {
      // ignore
    }
    inputCtxRef.current = null;

    try {
      void outputCtxRef.current?.close();
    } catch {
      // ignore
    }
    outputCtxRef.current = null;

    setVoiceActive(false);
    setVoiceStatus('Hazır');
  };

  useEffect(() => {
    return () => {
      stopVoiceSession();
    };
  }, []);

  const handleCopy = async (id: string, text: string) => {
    const ok = await onCopyText(text);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    }
  };

  // --- Tab 1: Chat ---
  const sendChatPrompt = async (promptText: string) => {
    if (!promptText.trim() || chatLoading) return;
    setChatError(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now().toString(36)}`,
      role: 'user',
      text: promptText.trim(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setChatInput('');
    setChatLoading(true);

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: userMsg.text,
          model: chatModel,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
          siteContext: liveSiteContext,
        }),
      });
      const data = (await res.json()) as { reply?: string; model?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now().toString(36)}`,
          role: 'assistant',
          text: data.reply || 'Yanıt alınamadı.',
          model: data.model || chatModel,
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Sohbet isteği başarısız oldu.');
    } finally {
      setChatLoading(false);
    }
  };

  const runQuickAction = (type: 'whatsapp' | 'workorder' | 'exec' | 'cleanup') => {
    if (type === 'whatsapp') {
      void sendChatPrompt(
        'Canlı şantiye verilerine göre seçili şantiye için standart kalın (*metin*) ve emojili WhatsApp Günlük Şantiye Raporu yaz. Aktif işler, kişi sayıları, tamamlananlar ve acil notları net belirt.'
      );
    } else if (type === 'workorder') {
      void sendChatPrompt(
        'Prime Ofis 36 Ofis + 6 Kollektör matrisindeki açık Eksik / Revizyon satırları ve kritik kontrol notlarından (BB-5, BB-12, kollektörler vb.) ekip bazlı önceliklendirilmiş WhatsApp İş Emri listesi çıkar.'
      );
    } else if (type === 'exec') {
      void sendChatPrompt(
        'Üst yönetim için tüm şantiyelerin genel ilerleme, ofis kabul oranı, kritik riskler, beton/demir metraj toplamları ve acil karar gerektiren başlıkları içeren kısa Yönetici Özeti oluştur.'
      );
    } else {
      const sourceText = rawNoteInput.trim()
        ? `Aşağıdaki ham saha notunu profesyonel, maddeli ve WhatsApp/resmi tutanak formatına uygun şekilde düzenle:\n\n${rawNoteInput.trim()}`
        : 'Mevcut şantiye not defterindeki ve imalat kartlarındaki saha notlarını derleyip net, maddeli ve kurumsal bir saha tutanağı haline getir.';
      void sendChatPrompt(sourceText);
    }
  };

  // --- Tab 2: Document Analysis ---
  const handleAnalyzeDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile || docLoading) return;
    setDocError(null);
    setDocLoading(true);
    try {
      const buffer = await docFile.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let bin = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        bin += String.fromCharCode(bytes[i]);
      }
      const base64Data = btoa(bin);

      // Infer MIME if browser leaves it empty for office extensions
      let mimeType = docFile.type;
      const lower = docFile.name.toLowerCase();
      if (!mimeType) {
        if (lower.endsWith('.pdf')) mimeType = 'application/pdf';
        else if (lower.endsWith('.docx'))
          mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        else if (lower.endsWith('.xlsx'))
          mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        else if (lower.endsWith('.pptx'))
          mimeType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
        else if (lower.endsWith('.csv')) mimeType = 'text/csv';
        else if (lower.endsWith('.txt')) mimeType = 'text/plain';
      }

      const res = await fetch('/api/ai/analyze-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: docFile.name,
          mimeType,
          base64Data,
          prompt: docPrompt,
          siteContext: liveSiteContext,
        }),
      });
      const data = (await res.json()) as { analysis?: string; error?: string };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setDocResult(data.analysis || 'Analiz üretilemedi.');
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Belge analizi başarısız oldu.');
    } finally {
      setDocLoading(false);
    }
  };

  // --- Tab 3: Live Voice ---
  const startVoiceSession = async () => {
    setVoiceError(null);
    setVoiceStatus('Mikrofon ve ses bağlantısı hazırlanıyor...');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        setVoiceStatus('Canlı ses oturumu başlatılıyor...');
        ws.send(JSON.stringify({ type: 'init', siteContext: liveSiteContext }));

        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        source.connect(processor);
        processor.connect(inputCtx.destination);

        processor.onaudioprocess = (ev) => {
          if (mutedRef.current || ws.readyState !== WebSocket.OPEN) return;
          const b64 = pcmFloatToBase64(ev.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ audio: b64 }));
        };
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as {
            ready?: boolean;
            audio?: string;
            inputTranscript?: string;
            outputTranscript?: string;
            interrupted?: boolean;
            error?: string;
            closed?: boolean;
          };

          if (msg.ready) {
            setVoiceActive(true);
            setVoiceStatus('Dinliyor — konuşabilirsiniz (gemini-4-live)');
          }
          if (msg.error) {
            setVoiceError(msg.error);
            stopVoiceSession();
          }
          if (msg.closed) {
            stopVoiceSession();
          }
          if (msg.interrupted) {
            activeSourcesRef.current.forEach((s) => {
              try {
                s.stop();
              } catch {
                // ignore
              }
            });
            activeSourcesRef.current = [];
            if (outputCtxRef.current) {
              nextStartTimeRef.current = outputCtxRef.current.currentTime;
            }
          }
          if (msg.audio && outputCtxRef.current) {
            const floatData = base64ToPcmFloat(msg.audio);
            const buf = outputCtxRef.current.createBuffer(1, floatData.length, 24000);
            buf.copyToChannel(new Float32Array(floatData), 0);
            const srcNode = outputCtxRef.current.createBufferSource();
            srcNode.buffer = buf;
            srcNode.connect(outputCtxRef.current.destination);
            const startAt = Math.max(outputCtxRef.current.currentTime, nextStartTimeRef.current);
            srcNode.start(startAt);
            nextStartTimeRef.current = startAt + buf.duration;
            activeSourcesRef.current.push(srcNode);
            srcNode.onended = () => {
              activeSourcesRef.current = activeSourcesRef.current.filter((n) => n !== srcNode);
            };
          }
          if (msg.inputTranscript?.trim()) {
            setVoiceTranscripts((prev) => [
              ...prev.slice(-24),
              { id: `in-${Date.now()}-${Math.random()}`, speaker: 'Sen', text: msg.inputTranscript!.trim() },
            ]);
          }
          if (msg.outputTranscript?.trim()) {
            setVoiceTranscripts((prev) => [
              ...prev.slice(-24),
              { id: `out-${Date.now()}-${Math.random()}`, speaker: 'Asistan', text: msg.outputTranscript!.trim() },
            ]);
          }
        } catch {
          // ignore
        }
      };

      ws.onerror = () => {
        setVoiceError('Canlı ses WebSocket bağlantısı kurulamadı.');
        stopVoiceSession();
      };
    } catch (err) {
      setVoiceError(
        err instanceof Error
          ? err.message
          : 'Mikrofon izni alınamadı veya canlı ses başlatılamadı.'
      );
      stopVoiceSession();
    }
  };

  // --- Tab 4: Technical Research ---
  const handleRunResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!researchQuery.trim() || researchLoading) return;
    setResearchError(null);
    setResearchLoading(true);
    try {
      const res = await fetch('/api/ai/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: researchQuery.trim(),
          siteContext: liveSiteContext,
        }),
      });
      const data = (await res.json()) as {
        report?: string;
        sources?: Array<{ url: string; title: string }>;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setResearchResult({
        report: data.report || 'Sonuç alınamadı.',
        sources: Array.isArray(data.sources) ? data.sources : [],
      });
    } catch (err) {
      setResearchError(err instanceof Error ? err.message : 'Araştırma başarısız oldu.');
    } finally {
      setResearchLoading(false);
    }
  };

  // --- Tab 5: Editable Layered SVG ---
  const parseAndMountSvg = (rawSvg: string) => {
    const clean = DOMPurify.sanitize(rawSvg, {
      USE_PROFILES: { svg: true, svgFilters: true },
      ADD_ATTR: ['data-layer-name'],
    });
    const parser = new DOMParser();
    const doc = parser.parseFromString(clean, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (!svgEl) {
      throw new Error('SVG ayrıştırılamadı.');
    }

    const topGroups = Array.from(svgEl.children).filter(
      (el) => el.tagName.toLowerCase() === 'g'
    );

    const detectedLayers: EditableSvgLayer[] = topGroups.map((g, idx) => {
      const id = g.getAttribute('id') || `layer-${idx + 1}`;
      g.setAttribute('id', id);
      const name = g.getAttribute('data-layer-name') || id.replace(/^layer[-_]?/i, 'Katman ');
      return {
        id,
        name,
        visible: g.getAttribute('display') !== 'none',
        accentColor: '#0f172a',
      };
    });

    const textNodes = Array.from(svgEl.querySelectorAll('text')).map((t, index) => ({
      index,
      text: (t.textContent || '').trim(),
    }));

    setSvgMarkup(new XMLSerializer().serializeToString(svgEl));
    setSvgLayers(detectedLayers);
    setSvgTexts(textNodes);
  };

  const handleGenerateLayers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!layerPrompt.trim() || layerLoading) return;
    setLayerError(null);
    setLayerLoading(true);
    try {
      const res = await fetch('/api/ai/layers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: layerPrompt.trim(),
          siteContext: liveSiteContext,
        }),
      });
      const data = (await res.json()) as { svg?: string; error?: string };
      if (!res.ok || !data.svg) throw new Error(data.error || `HTTP ${res.status}`);
      parseAndMountSvg(data.svg);
    } catch (err) {
      setLayerError(err instanceof Error ? err.message : 'Katmanlı şema üretilemedi.');
    } finally {
      setLayerLoading(false);
    }
  };

  const mutateSvgDom = (mutator: (svgEl: SVGSVGElement) => void) => {
    if (!svgMarkup) return;
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgMarkup, 'image/svg+xml');
    const svgEl = doc.querySelector('svg');
    if (!svgEl) return;
    mutator(svgEl);
    const serialized = new XMLSerializer().serializeToString(svgEl);
    const safe = DOMPurify.sanitize(serialized, {
      USE_PROFILES: { svg: true, svgFilters: true },
      ADD_ATTR: ['data-layer-name'],
    });
    setSvgMarkup(safe);
  };

  const handleToggleLayerVisibility = (layerId: string) => {
    setSvgLayers((prev) =>
      prev.map((l) => (l.id === layerId ? { ...l, visible: !l.visible } : l))
    );
    mutateSvgDom((svgEl) => {
      const g = svgEl.querySelector(`#${CSS.escape(layerId)}`);
      if (!g) return;
      const isHidden = g.getAttribute('display') === 'none';
      if (isHidden) g.removeAttribute('display');
      else g.setAttribute('display', 'none');
    });
  };

  const handleMoveLayer = (layerId: string, direction: -1 | 1) => {
    const idx = svgLayers.findIndex((l) => l.id === layerId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= svgLayers.length) return;

    const reordered = [...svgLayers];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    setSvgLayers(reordered);

    mutateSvgDom((svgEl) => {
      for (const layer of reordered) {
        const g = svgEl.querySelector(`#${CSS.escape(layer.id)}`);
        if (g) svgEl.appendChild(g);
      }
    });
  };

  const handleRecolorLayer = (layerId: string, color: string) => {
    setSvgLayers((prev) =>
      prev.map((l) => (l.id === layerId ? { ...l, accentColor: color } : l))
    );
    mutateSvgDom((svgEl) => {
      const g = svgEl.querySelector(`#${CSS.escape(layerId)}`);
      if (!g) return;
      g.querySelectorAll('path, rect, line, circle, polyline, polygon').forEach((el) => {
        if (el.getAttribute('stroke') && el.getAttribute('stroke') !== 'none') {
          el.setAttribute('stroke', color);
        }
      });
    });
  };

  const handleEditSvgText = (textIndex: number, nextValue: string) => {
    setSvgTexts((prev) =>
      prev.map((t) => (t.index === textIndex ? { ...t, text: nextValue } : t))
    );
    mutateSvgDom((svgEl) => {
      const textEls = svgEl.querySelectorAll('text');
      const target = textEls[textIndex];
      if (target) target.textContent = nextValue;
    });
  };

  const handleExportSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bluelife-primeofis-sema-${Date.now().toString(36)}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  useEffect(() => {
    if (!svgContainerRef.current) return;
    if (!svgMarkup) {
      svgContainerRef.current.innerHTML = '';
      return;
    }
    const sanitized = DOMPurify.sanitize(svgMarkup, {
      USE_PROFILES: { svg: true, svgFilters: true },
      ADD_ATTR: ['data-layer-name'],
    });
    svgContainerRef.current.innerHTML = sanitized;
    const svgNode = svgContainerRef.current.querySelector('svg');
    if (svgNode) {
      svgNode.style.width = '100%';
      svgNode.style.height = 'auto';
      svgNode.style.display = 'block';
    }
  }, [svgMarkup]);

  const siteLabel =
    activeSite === 'all'
      ? 'Tüm Şantiyeler'
      : `${SITE_MAP[activeSite].label} (${SITE_MAP[activeSite].tag})`;

  return (
    <CollapsibleSection
      id="bolum-5"
      kicker={`Bölüm 5 · ${siteLabel} · Sunucu Taraflı Gemini API · Canlı Şantiye Bağlamı`}
      title="Gemini AI Şantiye Asistanı & Atölyesi"
      icon={<Sparkles className="h-5 w-5 text-[#d97706] shrink-0" />}
      summaryText="Hızlı WhatsApp / İş Emri · Belge Analizi · Canlı Sesli Asistan · Teknik Araştırma · SVG Şema"
      isOpen={isOpen}
      onToggle={onToggle}
      printVisible={false}
    >
      {/* Workshop Sub-Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto rounded-lg bg-slate-100 p-1">
        {[
          { id: 'chat', label: 'Hızlı Asistan & Sohbet', icon: MessageSquare },
          { id: 'docs', label: 'Belge Analizi', icon: FileSpreadsheet },
          { id: 'voice', label: 'Canlı Sesli Görüşme', icon: Mic },
          { id: 'research', label: 'Teknik Araştırma', icon: FileSearch },
          { id: 'layers', label: 'Katmanlı SVG Şema', icon: Layers },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as WorkshopTab)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-white text-[#0f172a] shadow-xs'
                  : 'text-slate-600 hover:text-[#0f172a]'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#d97706]' : 'text-slate-500'}`} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Quick Site Assistant & Multi-turn Chat */}
      {activeTab === 'chat' && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={chatLoading}
                onClick={() => runQuickAction('whatsapp')}
                className="rounded-md bg-[#0f172a] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                WhatsApp Günlük Rapor Yaz
              </button>
              <button
                type="button"
                disabled={chatLoading}
                onClick={() => runQuickAction('workorder')}
                className="rounded-md bg-[#d97706] px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                Açık Eksiklerden İş Emri Çıkar
              </button>
              <button
                type="button"
                disabled={chatLoading}
                onClick={() => runQuickAction('exec')}
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0f172a] hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                Yönetici Özeti Oluştur
              </button>
              <button
                type="button"
                disabled={chatLoading}
                onClick={() => runQuickAction('cleanup')}
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0f172a] hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                Ham Saha Notunu Düzenle
              </button>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="ai-model-sel" className="text-xs text-slate-500">
                Model:
              </label>
              <select
                id="ai-model-sel"
                value={chatModel}
                onChange={(e) =>
                  setChatModel(
                    e.target.value as 'gemini-2.5-flash' | 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite'
                  )
                }
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
              >
                <option value="gemini-2.5-flash">gemini-2.5-flash (Önerilen)</option>
                <option value="gemini-4-hydrogen">gemini-4-hydrogen (Genel Analiz)</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Hızlı)</option>
              </select>
            </div>
          </div>

          <div>
            <input
              type="text"
              value={rawNoteInput}
              onChange={(e) => setRawNoteInput(e.target.value)}
              placeholder="İsteğe bağlı: 'Ham Saha Notunu Düzenle' için dağınık saha notunuzu buraya yapıştırın..."
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-[#0f172a] placeholder:text-slate-400 focus:border-[#d97706] focus:bg-white focus:outline-none"
            />
          </div>

          {/* Scrollable Chat Thread */}
          <div className="max-h-[400px] min-h-[190px] overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
            {messages.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Yukarıdaki tek tık rapor butonlarından birini seçin veya aşağıdan canlı şantiye verileri hakkında soru sorun.
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-[#0f172a] text-white'
                        : 'border border-slate-200 bg-white text-[#0f172a]'
                    }`}
                  >
                    <div className="whitespace-pre-wrap">{msg.text}</div>
                    {msg.role === 'assistant' && (
                      <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-100 pt-1.5 text-[11px] text-slate-400">
                        <span className="font-mono">{msg.model}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(msg.id, msg.text)}
                          className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-[#0f172a] cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedId === msg.id ? 'Kopyalandı' : 'Kopyala'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            {chatLoading && (
              <div className="inline-flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#d97706]" />
                Gemini canlı şantiye verilerini değerlendiriyor...
              </div>
            )}
          </div>

          {chatError && <p className="text-xs font-medium text-red-700">{chatError}</p>}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendChatPrompt(chatInput);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Örn. 2. kattaki açık eksikler için tesisat ekibine yarınki öncelik planını yaz..."
              className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2.5 text-xs text-[#0f172a] placeholder:text-slate-400 focus:border-[#d97706] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || chatLoading}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0f172a] px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Gönder
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                title="Sohbet geçmişini temizle"
                className="rounded-md border border-slate-300 p-2.5 text-slate-500 hover:bg-slate-50 hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </form>
        </div>
      )}

      {/* TAB 2: Document & File Analysis (PDF, DOCX, XLSX, PPTX) */}
      {activeTab === 'docs' && (
        <div className="mt-5 space-y-4">
          <form onSubmit={handleAnalyzeDoc} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="md:col-span-5">
                <label htmlFor="doc-upload" className="block text-xs font-medium text-slate-700">
                  Belge Yükle (PDF, DOCX, XLSX, PPTX, CSV, Görsel)
                </label>
                <input
                  id="doc-upload"
                  type="file"
                  accept=".pdf,.docx,.xlsx,.pptx,.txt,.csv,image/*"
                  onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                  className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 file:mr-2.5 file:rounded file:border-0 file:bg-[#0f172a] file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-white cursor-pointer"
                />
              </div>
              <div className="md:col-span-5">
                <label htmlFor="doc-prompt" className="block text-xs font-medium text-slate-700">
                  Analiz İsteği
                </label>
                <input
                  id="doc-prompt"
                  type="text"
                  value={docPrompt}
                  onChange={(e) => setDocPrompt(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                />
              </div>
              <div className="flex items-end md:col-span-2">
                <button
                  type="submit"
                  disabled={!docFile || docLoading}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-[#d97706] px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  {docLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5" />}
                  {docLoading ? 'Analiz...' : 'Analiz Et'}
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-slate-500">Hızlı şablon:</span>
              {[
                'Hakediş ve metraj kalemlerini tablo olarak çıkar.',
                'Teknik şartnamedeki kritik test ve kabul değerlerini listele.',
                'Belgedeki eksik, gecikme ve malzeme risklerini özetle.',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDocPrompt(preset)}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </form>

          {docError && <p className="text-xs font-medium text-red-700">{docError}</p>}

          {docResult && (
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <span className="text-xs font-semibold text-[#0f172a]">
                  Belge Analiz Sonucu (gemini-4-hydrogen)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('doc-res', docResult)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0f172a] cursor-pointer"
                >
                  {copiedId === 'doc-res' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedId === 'doc-res' ? 'Kopyalandı' : 'Kopyala'}
                </button>
              </div>
              <div className="mt-3 whitespace-pre-wrap text-xs leading-relaxed text-slate-800">
                {docResult}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Real-Time Voice Conversations (gemini-4-live) */}
      {activeTab === 'voice' && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-semibold text-[#0f172a]">
                Gerçek Zamanlı Sesli Saha Asistanı (gemini-4-live)
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                Durum: <strong className="text-[#0f172a]">{voiceStatus}</strong> · 16kHz mikrofon girişi / 24kHz canlı ses yanıtı
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!voiceActive ? (
                <button
                  type="button"
                  onClick={startVoiceSession}
                  className="inline-flex items-center gap-2 rounded-md bg-[#d97706] px-4 py-2.5 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap cursor-pointer"
                >
                  <Mic className="h-4 w-4" />
                  Sesli Görüşmeyi Başlat
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setVoiceMuted((m) => !m)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                      voiceMuted
                        ? 'border-red-300 bg-red-50 text-red-700'
                        : 'border-slate-300 bg-white text-[#0f172a]'
                    }`}
                  >
                    {voiceMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                    {voiceMuted ? 'Mikrofon Kapalı' : 'Sustur'}
                  </button>
                  <button
                    type="button"
                    onClick={stopVoiceSession}
                    className="rounded-md bg-red-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap cursor-pointer"
                  >
                    Görüşmeyi Bitir
                  </button>
                </>
              )}
            </div>
          </div>

          {voiceError && <p className="text-xs font-medium text-red-700">{voiceError}</p>}

          <div className="max-h-[280px] min-h-[140px] overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 space-y-2">
            {voiceTranscripts.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Görüşmeyi başlattığınızda canlı Türkçe konuşma dökümü burada akar. Sahada yürürken "Prime Ofis açık eksikleri oku" veya "Beton metraj toplamı kaç?" diye sorabilirsiniz.
              </p>
            ) : (
              voiceTranscripts.map((item) => (
                <div key={item.id} className="text-xs leading-relaxed">
                  <span className={`font-semibold ${item.speaker === 'Sen' ? 'text-[#0f172a]' : 'text-[#d97706]'}`}>
                    {item.speaker}:
                  </span>{' '}
                  <span className="text-slate-700">{item.text}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Web-Grounded Technical Research */}
      {activeTab === 'research' && (
        <div className="mt-5 space-y-4">
          <form onSubmit={handleRunResearch} className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <label htmlFor="res-query" className="block text-xs font-medium text-slate-700">
              Web Destekli Teknik Mevzuat / Standart / Malzeme Araştırması (Google Search Grounding)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="res-query"
                type="text"
                value={researchQuery}
                onChange={(e) => setResearchQuery(e.target.value)}
                className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!researchQuery.trim() || researchLoading}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0f172a] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                {researchLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSearch className="h-3.5 w-3.5" />}
                {researchLoading ? 'Araştırılıyor...' : 'Araştırmayı Başlat'}
              </button>
            </div>
          </form>

          {researchError && <p className="text-xs font-medium text-red-700">{researchError}</p>}

          {researchResult && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <span className="text-xs font-semibold text-[#0f172a]">Araştırma Bulguları</span>
                <button
                  type="button"
                  onClick={() => handleCopy('res-copy', researchResult.report)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0f172a] cursor-pointer"
                >
                  {copiedId === 'res-copy' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedId === 'res-copy' ? 'Kopyalandı' : 'Kopyala'}
                </button>
              </div>
              <div className="whitespace-pre-wrap text-xs leading-relaxed text-slate-800">
                {researchResult.report}
              </div>
              {researchResult.sources.length > 0 && (
                <div className="border-t border-slate-100 pt-3">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Kaynaklar ({researchResult.sources.length})
                  </div>
                  <ul className="mt-1.5 space-y-1 text-xs">
                    {researchResult.sources.map((src) => (
                      <li key={src.url}>
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#0f172a] underline decoration-slate-300 hover:text-[#d97706]"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0" />
                          <span>{src.title}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: Editable Layered SVG Schematic Builder */}
      {activeTab === 'layers' && (
        <div className="mt-5 space-y-4">
          <form onSubmit={handleGenerateLayers} className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <label htmlFor="svg-prompt" className="block text-xs font-medium text-slate-700">
              Düzenlenebilir Katmanlı Şantiye Şeması / İSG Levhası / Kat Diyagramı (SVG)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="svg-prompt"
                type="text"
                value={layerPrompt}
                onChange={(e) => setLayerPrompt(e.target.value)}
                className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!layerPrompt.trim() || layerLoading}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#d97706] px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                {layerLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Layers className="h-3.5 w-3.5" />}
                {layerLoading ? 'Üretiliyor...' : 'Katmanlı SVG Üret'}
              </button>
            </div>
          </form>

          {layerError && <p className="text-xs font-medium text-red-700">{layerError}</p>}

          {svgMarkup && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="rounded-lg border border-slate-200 bg-white p-3 lg:col-span-8">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0f172a]">
                    DOMPurify Doğrulamalı Canlı SVG Önizleme
                  </span>
                  <button
                    type="button"
                    onClick={handleExportSvg}
                    className="inline-flex items-center gap-1 rounded-md bg-[#0f172a] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    .SVG İndir
                  </button>
                </div>
                <div
                  ref={svgContainerRef}
                  className="overflow-hidden rounded border border-slate-200 bg-slate-50"
                />
              </div>

              <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-3 lg:col-span-4">
                <div>
                  <div className="text-xs font-semibold text-[#0f172a]">
                    Katmanlar ({svgLayers.length})
                  </div>
                  <ul className="mt-2 space-y-1.5">
                    {svgLayers.map((layer, idx) => (
                      <li
                        key={layer.id}
                        className="flex items-center justify-between gap-1.5 rounded border border-slate-200 bg-white px-2 py-1.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleLayerVisibility(layer.id)}
                          className="inline-flex items-center gap-1.5 truncate text-left font-medium text-[#0f172a] cursor-pointer"
                        >
                          {layer.visible ? (
                            <Eye className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          )}
                          <span className={layer.visible ? '' : 'line-through text-slate-400'}>
                            {layer.name}
                          </span>
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          <input
                            type="color"
                            value={layer.accentColor}
                            onChange={(e) => handleRecolorLayer(layer.id, e.target.value)}
                            title="Katman çizgi rengini değiştir"
                            className="h-5 w-5 cursor-pointer rounded border border-slate-300"
                          />
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveLayer(layer.id, -1)}
                            aria-label="Katmanı yukarı taşı"
                            className="p-0.5 text-slate-500 hover:text-[#0f172a] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === svgLayers.length - 1}
                            onClick={() => handleMoveLayer(layer.id, 1)}
                            aria-label="Katmanı aşağı taşı"
                            className="p-0.5 text-slate-500 hover:text-[#0f172a] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                {svgTexts.length > 0 && (
                  <div className="border-t border-slate-200 pt-3">
                    <div className="text-xs font-semibold text-[#0f172a]">
                      Canlı Metin Düzenleme ({svgTexts.length})
                    </div>
                    <div className="mt-2 max-h-[190px] space-y-1.5 overflow-y-auto pr-1">
                      {svgTexts.slice(0, 14).map((t) => (
                        <input
                          key={t.index}
                          type="text"
                          value={t.text}
                          onChange={(e) => handleEditSvgText(t.index, e.target.value)}
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </CollapsibleSection>
  );
};
