import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Shared server-side Gemini clients (never expose GEMINI_API_KEY to browser)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
]);

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

function hasApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(raw)) {
    return {
      status: 403,
      message:
        'Gemini API anahtarı geçersiz veya yetkisiz. Lütfen Settings > Secrets panelinden GEMINI_API_KEY değerini kontrol edin.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {
      status: 429,
      message:
        'Gemini API kota sınırına ulaşıldı. Birkaç saniye bekleyip tekrar deneyin veya daha hızlı model (gemini-3.5-flash-lite) seçin.',
    };
  }
  return {
    status: 500,
    message: `Gemini isteği tamamlanamadı: ${raw.slice(0, 260)}`,
  };
}

function safeContextText(context: unknown): string {
  if (typeof context !== 'string') return '';
  return context.slice(0, 24000);
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  app.use(express.json({ limit: '22mb' }));

  // Health & status check (no secrets exposed)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: hasApiKey(),
    });
  });

  // 1. Multi-turn Gemini Site Assistant & Quick Actions
  app.post('/api/ai/chat', async (req, res) => {
    if (!hasApiKey()) {
      res.status(503).json({
        error:
          'Sunucuda GEMINI_API_KEY yapılandırılmamış. Settings > Secrets panelinden anahtar ekleyin.',
      });
      return;
    }

    try {
      const { prompt, model, history, siteContext } = req.body ?? {};
      if (typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Lütfen bir soru veya komut yazın.' });
        return;
      }

      const selectedModel =
        typeof model === 'string' && ALLOWED_CHAT_MODELS.has(model)
          ? model
          : 'gemini-2.5-flash';

      const contextBlock = safeContextText(siteContext);
      const systemInstruction = [
        'Sen BLUE LİFE & PRİME OFİS şantiyelerinin deneyimli kıdemli saha mühendisi ve şantiye koordinasyon asistanısın.',
        'Yanıtlarını her zaman net, aksiyon odaklı, profesyonel Türkçe ile yaz.',
        'WhatsApp raporu istendiğinde kalın (*başlık*) ve standart şantiye düzenini kullan.',
        'İş emri istendiğinde sorumlu ekip, kat/ofis/BB kodu, kritik teknik detay ve öncelik sırasını belirt.',
        'Verilen canlı şantiye verilerine sadık kal; veride olmayan sayı veya ofis bilgisi uydurma.',
        contextBlock ? `\n--- CANLI ŞANTİYE BAĞLAMI ---\n${contextBlock}` : '',
      ].join('\n');

      const inputSteps: Array<Record<string, unknown>> = [];
      if (Array.isArray(history)) {
        for (const item of history.slice(-16)) {
          if (!item || typeof item.text !== 'string' || !item.text.trim()) continue;
          if (item.role === 'user') {
            inputSteps.push({
              type: 'user_input',
              content: [{ type: 'text', text: item.text.slice(0, 6000) }],
            });
          } else if (item.role === 'assistant') {
            inputSteps.push({
              type: 'model_output',
              content: [{ type: 'text', text: item.text.slice(0, 8000) }],
            });
          }
        }
      }

      inputSteps.push({
        type: 'user_input',
        content: [{ type: 'text', text: prompt.trim().slice(0, 8000) }],
      });

      const interaction = await ai.interactions.create({
        model: selectedModel,
        input: inputSteps as never,
        system_instruction: systemInstruction,
        store: false,
      });

      res.json({
        reply: interaction.output_text?.trim() || 'Yanıt üretilemedi.',
        model: selectedModel,
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Document & File Analysis (PDF, DOCX, XLSX, PPTX, TXT, CSV, Images)
  app.post('/api/ai/analyze-doc', async (req, res) => {
    if (!hasApiKey()) {
      res.status(503).json({
        error:
          'Sunucuda GEMINI_API_KEY yapılandırılmamış. Settings > Secrets panelinden anahtar ekleyin.',
      });
      return;
    }

    try {
      const { fileName, mimeType, base64Data, prompt, siteContext } = req.body ?? {};
      if (typeof mimeType !== 'string' || !ALLOWED_DOC_MIMES.has(mimeType)) {
        res.status(400).json({
          error:
            'Desteklenmeyen dosya türü. PDF, DOCX, XLSX, PPTX, TXT, CSV veya JPEG/PNG yükleyin.',
        });
        return;
      }
      if (typeof base64Data !== 'string' || base64Data.length < 16) {
        res.status(400).json({ error: 'Dosya içeriği okunamadı.' });
        return;
      }
      // ~15MB binary limit
      if (base64Data.length > 21_000_000) {
        res.status(413).json({ error: 'Dosya boyutu 15 MB sınırını aşıyor.' });
        return;
      }

      const safeFileName = typeof fileName === 'string' ? fileName.slice(0, 160) : 'belge';
      const userQuestion =
        typeof prompt === 'string' && prompt.trim()
          ? prompt.trim().slice(0, 3000)
          : 'Bu belgeyi şantiye yönetimi açısından özetle; önemli teknik değerleri, metraj/malzeme kalemlerini, riskleri ve aksiyon maddelerini Türkçe olarak çıkar.';

      const contextBlock = safeContextText(siteContext);
      const isTextDoc = mimeType === 'text/plain' || mimeType === 'text/csv';
      const isImage = mimeType.startsWith('image/');

      let inputPayload: Array<Record<string, unknown>>;
      if (isTextDoc) {
        const decodedText = Buffer.from(base64Data, 'base64').toString('utf-8').slice(0, 45000);
        inputPayload = [
          {
            type: 'text',
            text: `Dosya adı: ${safeFileName}\n\nDosya İçeriği:\n${decodedText}\n\nGörev: ${userQuestion}`,
          },
        ];
      } else {
        inputPayload = [
          {
            type: isImage ? 'image' : 'document',
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: 'text',
            text: `Dosya adı: ${safeFileName}\nGörev: ${userQuestion}`,
          },
        ];
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: inputPayload as never,
        system_instruction: [
          'Sen bir inşaat ve şantiye teknik belge analistisin (BLUE LİFE & PRİME OFİS).',
          'Yüklenen PDF, Word, Excel, PowerPoint veya saha dosyasındaki verileri doğru çıkar; özet, kritik teknik noktalar, varsa metraj/birim listesi ve şantiye aksiyon önerilerini düzenli Türkçe başlıklarla sun.',
          contextBlock ? `\n--- MEVCUT ŞANTİYE ÖZETİ ---\n${contextBlock.slice(0, 6000)}` : '',
        ].join('\n'),
        store: false,
      });

      res.json({
        analysis: interaction.output_text?.trim() || 'Belge analizi üretilemedi.',
        fileName: safeFileName,
        model: 'gemini-4-hydrogen',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Web-Grounded Technical & Construction Research (Google Search Grounding via gemini-4-hydrogen)
  app.post('/api/ai/research', async (req, res) => {
    if (!hasApiKey()) {
      res.status(503).json({
        error:
          'Sunucuda GEMINI_API_KEY yapılandırılmamış. Settings > Secrets panelinden anahtar ekleyin.',
      });
      return;
    }

    try {
      const { query, siteContext } = req.body ?? {};
      if (typeof query !== 'string' || !query.trim()) {
        res.status(400).json({ error: 'Araştırma konusunu girin.' });
        return;
      }

      const contextBlock = safeContextText(siteContext);
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: query.trim().slice(0, 3000),
        tools: [{ type: 'google_search' }],
        system_instruction: [
          'Sen Türkiye inşaat mevzuatı, TS standartları, mekanik/elektrik tesisat ve malzeme tedariği konusunda uzman araştırma mühendisisin.',
          'Güncel web kaynaklarını tarayarak doğrulanabilir, teknik ve uygulanabilir bir Türkçe araştırma raporu hazırla.',
          'Yanıtı: 1) Kısa Yönetici Özeti, 2) Teknik Bulgular ve Standartlar, 3) Şantiye Uygulama Önerileri başlıklarıyla sun.',
          contextBlock ? `\n--- İLGİLİ ŞANTİYE BAĞLAMI ---\n${contextBlock.slice(0, 4000)}` : '',
        ].join('\n'),
        store: false,
      });

      const sourcesMap = new Map<string, { url: string; title: string }>();
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text' && 'annotations' in block && Array.isArray(block.annotations)) {
              for (const ann of block.annotations) {
                if (
                  ann &&
                  typeof ann === 'object' &&
                  'type' in ann &&
                  ann.type === 'url_citation' &&
                  'url' in ann &&
                  typeof ann.url === 'string'
                ) {
                  try {
                    const parsed = new URL(ann.url);
                    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
                      const title =
                        'title' in ann && typeof ann.title === 'string' && ann.title.trim()
                          ? ann.title.trim()
                          : parsed.hostname;
                      sourcesMap.set(parsed.href, { url: parsed.href, title });
                    }
                  } catch {
                    // Ignore invalid URL
                  }
                }
              }
            }
          }
        }
      }

      res.json({
        report: interaction.output_text?.trim() || 'Araştırma raporu oluşturulamadı.',
        sources: Array.from(sourcesMap.values()),
        model: 'gemini-4-hydrogen',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. Editable Layered SVG Site Schematic / Signage Generator (gemini-4-hydrogen, sanitized client-side with DOMPurify)
  app.post('/api/ai/layers', async (req, res) => {
    if (!hasApiKey()) {
      res.status(503).json({
        error:
          'Sunucuda GEMINI_API_KEY yapılandırılmamış. Settings > Secrets panelinden anahtar ekleyin.',
      });
      return;
    }

    try {
      const { prompt, siteContext } = req.body ?? {};
      if (typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Üretilecek şema veya katmanlı çizimi tanımlayın.' });
        return;
      }

      const contextBlock = safeContextText(siteContext);
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: [
          `İstek: ${prompt.trim().slice(0, 2000)}`,
          contextBlock ? `Şantiye özeti: ${contextBlock.slice(0, 2000)}` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
        system_instruction: [
          'Sen teknik mimari ve şantiye şeması (SVG) tasarımcısısın.',
          'YALNIZCA geçerli, kendi kendine yeten bir <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"> çıktısı döndür. Markdown kod bloğu dışında açıklama yazma.',
          'ZORUNLU KURALLAR:',
          '1) Tüm içeriği 4 ila 6 adet açıkça adlandırılmış üst düzey <g id="layer-..." data-layer-name="Türkçe Katman Adı"> grubu içinde düzenle (ör. Arka Plan & Izgara, Yapı & Duvarlar, Tesisat / Hatlar, Ölçü & Etiketler, Başlık & Antet).',
          '2) Düzenlenebilir <text> etiketleri ekle (Türkçe karakterler doğru olsun, script veya foreignObject veya on* olayları KESİNLİKLE kullanma).',
          '3) Kurumsal renk paletini kullan: koyu lacivert #0f172a, beyaz #ffffff, açık gri #f8fafc, altın #d97706, teknik mavi #2563eb ve uyarı kırmızı #dc2626.',
        ].join('\n'),
        store: false,
      });

      const rawText = interaction.output_text ?? '';
      const svgMatch = rawText.match(/<svg[\s\S]*?<\/svg>/i);
      if (!svgMatch) {
        res.status(422).json({
          error: 'Geçerli katmanlı SVG şeması üretilemedi. Lütfen daha net bir şema tarifi deneyin.',
        });
        return;
      }

      res.json({
        svg: svgMatch[0],
        model: 'gemini-4-hydrogen',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 5. Real-Time Voice Conversation WebSocket Bridge (gemini-4-live via v1beta)
  const wss = new WebSocketServer({ server: httpServer, path: '/api/live' });

  wss.on('connection', (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isConnecting = false;
    let closed = false;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const connectSession = async (siteContextText: string) => {
      if (isConnecting || liveSession || closed) return;
      if (!hasApiKey()) {
        sendSafe({
          error:
            'Sunucuda GEMINI_API_KEY bulunamadı. Settings > Secrets panelinden anahtar ekleyin.',
        });
        clientWs.close();
        return;
      }

      isConnecting = true;
      try {
        const session = await liveAi.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: [
              'Sen BLUE LİFE & PRİME OFİS şantiyelerinin sesli saha asistanısın.',
              'Kullanıcı şantiyede telefon veya bilgisayardan konuşarak durum soruyor ya da not alıyor.',
              'Her zaman akıcı, kısa ve net Türkçe konuş. Sayıları ve ofis/BB kodlarını anlaşılır söyle.',
              siteContextText
                ? `\nCanlı şantiye verileri:\n${siteContextText.slice(0, 8000)}`
                : '',
            ].join('\n'),
          },
          callbacks: {
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                sendSafe({ inputTranscript: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                sendSafe({ outputTranscript: content.outputTranscription.text });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendSafe({ audio: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                sendSafe({ interrupted: true });
              }
              if (content?.turnComplete) {
                sendSafe({ turnComplete: true });
              }
            },
            onerror: (err: unknown) => {
              const msg = err instanceof Error ? err.message : 'Canlı ses oturumu hatası';
              sendSafe({ error: msg });
            },
            onclose: () => {
              sendSafe({ closed: true });
            },
          },
        });

        if (closed) {
          session.close();
          return;
        }
        liveSession = session;
        sendSafe({ ready: true });
      } catch (err) {
        const formatted = formatGeminiError(err);
        sendSafe({ error: formatted.message });
      } finally {
        isConnecting = false;
      }
    };

    clientWs.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          siteContext?: string;
          audio?: string;
          text?: string;
        };

        if (msg.type === 'init') {
          await connectSession(safeContextText(msg.siteContext));
          return;
        }

        if (!liveSession) {
          await connectSession('');
        }

        if (msg.audio && liveSession) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.text && liveSession) {
          liveSession.sendRealtimeInput({ text: msg.text.slice(0, 2000) });
        }
      } catch {
        // Ignore malformed frames
      }
    });

    clientWs.on('close', () => {
      closed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
    });
  });

  // Frontend serving (Vite middlewares in dev, static dist in production)
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
