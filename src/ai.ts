import { addActivityLog, aiModelConfigs, aiProviders, appSettings, formatWib, voiceProfiles } from './store.js';

export function resolveAiProviderKey(slug: 'openrouter' | 'google_gemini'): string | null {
  const key = aiProviders[slug].api_key.trim();
  return key || null;
}

export function hasAnyConfiguredAiProvider(): boolean {
  return Boolean(resolveAiProviderKey('openrouter') || resolveAiProviderKey('google_gemini'));
}

export async function listGeminiModels(search = '', onlyGenerate = true): Promise<{
  ok: boolean;
  models?: Array<{
    id: string;
    name: string;
    supports_text_generation: boolean;
    input_token_limit?: number;
    output_token_limit?: number;
    supported_generation_methods?: string[];
  }>;
  message?: string;
}> {
  const apiKey = resolveAiProviderKey('google_gemini');
  if (!apiKey) {
    return { ok: false, message: 'API Key Google Gemini belum dikonfigurasi.' };
  }
  const baseUrl = aiProviders.google_gemini.base_url.replace(/\/$/, '');
  const url = `${baseUrl}/models?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) {
    const text = await res.text();
    return { ok: false, message: `Google Gemini API error (${res.status}): ${text.slice(0, 200)}` };
  }
  const data = (await res.json()) as {
    models?: Array<{
      name: string;
      displayName?: string;
      inputTokenLimit?: number;
      outputTokenLimit?: number;
      supportedGenerationMethods?: string[];
    }>;
  };

  let models = (data.models || []).map((m) => {
    const id = m.name.replace(/^models\//, '');
    const methods = m.supportedGenerationMethods || [];
    return {
      id,
      name: m.displayName || id,
      supports_text_generation: methods.includes('generateContent'),
      input_token_limit: m.inputTokenLimit,
      output_token_limit: m.outputTokenLimit,
      supported_generation_methods: methods,
    };
  });

  if (onlyGenerate) {
    models = models.filter((m) => m.supports_text_generation);
  }
  if (search.trim()) {
    const q = search.trim().toLowerCase();
    models = models.filter((m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q));
  }
  return { ok: true, models };
}

export async function testGeminiConnection(): Promise<{ ok: boolean; status: string; message: string }> {
  const rec = aiProviders.google_gemini;
  const apiKey = resolveAiProviderKey('google_gemini');
  if (!apiKey) {
    const msg = 'API Key Google Gemini belum dikonfigurasi.';
    rec.connection_status = 'not_configured';
    return { ok: false, status: 'not_configured', message: msg };
  }
  try {
    const list = await listGeminiModels('', true);
    if (!list.ok) {
      rec.connection_status = 'failed';
      rec.last_tested_at = new Date();
      rec.settings.test_history = [
        { status: 'failed', message: list.message || 'Koneksi gagal.', tested_at_wib: formatWib(new Date(), true) },
        ...(rec.settings.test_history || []),
      ].slice(0, 10);
      addActivityLog('ai_providers', 'test_connection', list.message || 'Gagal menguji Gemini.', 'warning');
      return { ok: false, status: 'failed', message: list.message || 'Koneksi gagal.' };
    }
    const msg = `Berhasil terhubung ke Google Gemini Developer API (${list.models?.length || 0} model teks tersedia).`;
    rec.connection_status = 'connected';
    rec.last_tested_at = new Date();
    rec.settings.test_history = [
      { status: 'connected', message: msg, tested_at_wib: formatWib(new Date(), true) },
      ...(rec.settings.test_history || []),
    ].slice(0, 10);
    addActivityLog('ai_providers', 'test_connection', msg, 'info');
    return { ok: true, status: 'connected', message: msg };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Kesalahan jaringan ke Gemini API.';
    rec.connection_status = 'failed';
    rec.last_tested_at = new Date();
    return { ok: false, status: 'failed', message: msg };
  }
}

export async function listOpenRouterModels(search = '', tier = 'all'): Promise<{
  ok: boolean;
  models?: Array<{ id: string; name: string; is_free: boolean }>;
  message?: string;
}> {
  const apiKey = resolveAiProviderKey('openrouter');
  if (!apiKey) {
    return { ok: false, message: 'API Key OpenRouter belum dikonfigurasi.' };
  }
  const baseUrl = aiProviders.openrouter.base_url.replace(/\/$/, '');
  const res = await fetch(`${baseUrl}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const text = await res.text();
    return { ok: false, message: `OpenRouter API error (${res.status}): ${text.slice(0, 200)}` };
  }
  const data = (await res.json()) as {
    data?: Array<{ id: string; name?: string; pricing?: { prompt?: string; completion?: string } }>;
  };

  let models = (data.data || []).map((m) => {
    const promptPrice = Number(m.pricing?.prompt ?? 1);
    const completionPrice = Number(m.pricing?.completion ?? 1);
    const isFree = m.id.includes(':free') || (promptPrice === 0 && completionPrice === 0);
    return { id: m.id, name: m.name || m.id, is_free: isFree };
  });

  if (tier === 'free') models = models.filter((m) => m.is_free);
  if (tier === 'paid') models = models.filter((m) => !m.is_free);
  if (search.trim()) {
    const q = search.trim().toLowerCase();
    models = models.filter((m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q));
  }
  return { ok: true, models: models.slice(0, 120) };
}

export async function testOpenRouterConnection(): Promise<{ ok: boolean; status: string; message: string }> {
  const rec = aiProviders.openrouter;
  const apiKey = resolveAiProviderKey('openrouter');
  if (!apiKey) {
    rec.connection_status = 'not_configured';
    return { ok: false, status: 'not_configured', message: 'API Key OpenRouter belum dikonfigurasi.' };
  }
  try {
    const res = await fetch(`${rec.base_url.replace(/\/$/, '')}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      rec.connection_status = 'failed';
      rec.last_tested_at = new Date();
      return { ok: false, status: 'failed', message: `OpenRouter mengembalikan status ${res.status}.` };
    }
    const msg = 'Berhasil terhubung ke OpenRouter API.';
    rec.connection_status = 'connected';
    rec.last_tested_at = new Date();
    addActivityLog('ai_providers', 'test_connection', msg, 'info');
    return { ok: true, status: 'connected', message: msg };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal menghubungi OpenRouter.';
    rec.connection_status = 'failed';
    rec.last_tested_at = new Date();
    return { ok: false, status: 'failed', message: msg };
  }
}

export async function callAiJson(
  systemPrompt: string,
  userPrompt: string,
  preferredProvider?: string | null,
): Promise<{ ok: boolean; data?: Record<string, unknown>; providerUsed?: string; message: string }> {
  const defaultSlug = (preferredProvider || appSettings.get('ai.default_provider') || 'openrouter') as
    | 'openrouter'
    | 'google_gemini';
  const fallbackEnabled = appSettings.get('ai.fallback_enabled') === '1';

  const order: Array<'openrouter' | 'google_gemini'> = [defaultSlug];
  if (fallbackEnabled) {
    const alt = defaultSlug === 'google_gemini' ? 'openrouter' : 'google_gemini';
    if (resolveAiProviderKey(alt)) order.push(alt);
  }

  let lastError = 'Belum ada AI Provider yang dikonfigurasi. Atur API Key di menu AI Provider.';

  for (const slug of order) {
    const key = resolveAiProviderKey(slug);
    if (!key) continue;
    try {
      if (slug === 'google_gemini') {
        const model =
          aiModelConfigs.find((m) => m.provider_slug === 'google_gemini' && m.is_default)?.model_id ||
          'gemini-2.5-flash';
        const baseUrl = aiProviders.google_gemini.base_url.replace(/\/$/, '');
        const res = await fetch(`${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature: aiProviders.google_gemini.settings.temperature ?? 0.7,
              maxOutputTokens: aiProviders.google_gemini.settings.max_output_tokens ?? 2048,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout((aiProviders.google_gemini.settings.timeout || 30) * 1000),
        });
        if (!res.ok) {
          lastError = `Gemini API error (${res.status}): ${(await res.text()).slice(0, 200)}`;
          continue;
        }
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = extractJsonObject(text);
        if (parsed) {
          return { ok: true, data: parsed, providerUsed: `Google Gemini (${model})`, message: 'OK' };
        }
        lastError = 'Respons Gemini tidak berformat JSON valid.';
      } else {
        const model =
          aiModelConfigs.find((m) => m.provider_slug === 'openrouter' && m.is_default)?.model_id ||
          'openai/gpt-4o-mini';
        const baseUrl = aiProviders.openrouter.base_url.replace(/\/$/, '');
        const res = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
            response_format: { type: 'json_object' },
          }),
          signal: AbortSignal.timeout((aiProviders.openrouter.settings.timeout || 30) * 1000),
        });
        if (!res.ok) {
          lastError = `OpenRouter API error (${res.status}): ${(await res.text()).slice(0, 200)}`;
          continue;
        }
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = json.choices?.[0]?.message?.content || '';
        const parsed = extractJsonObject(text);
        if (parsed) {
          return { ok: true, data: parsed, providerUsed: `OpenRouter (${model})`, message: 'OK' };
        }
        lastError = 'Respons OpenRouter tidak berformat JSON valid.';
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Gagal menghubungi AI Provider.';
    }
  }

  return { ok: false, message: lastError };
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}

export async function synthesizeGeminiTts(options: {
  text: string;
  modelId?: string;
  voiceId?: string;
  pacePreset?: string;
  styleInstruction?: string;
}): Promise<{
  ok: boolean;
  audioBase64?: string;
  mimeType?: string;
  durationSeconds?: number;
  sampleRate?: number;
  message: string;
}> {
  const apiKey = resolveAiProviderKey('google_gemini');
  if (!apiKey) {
    return {
      ok: false,
      message: 'Gemini API Key belum dikonfigurasi. Tambahkan API Key di Pengaturan AI Provider.',
    };
  }
  const profile = voiceProfiles.google_gemini_tts;
  const modelId = options.modelId || profile.metadata.model_id || 'gemini-2.5-flash-preview-tts';
  const voiceId = options.voiceId || profile.voice_id || 'Kore';
  const style = options.styleInstruction || profile.metadata.style_instruction || '';
  const paceCue =
    options.pacePreset === 'slow'
      ? 'Bicara dengan tempo pelan dan tenang.'
      : options.pacePreset === 'fast'
        ? 'Bicara dengan tempo sedikit cepat dan dinamis.'
        : 'Bicara dengan tempo normal dan jelas.';

  const promptText = `${style} ${paceCue}\n\n${options.text}`.trim();
  const baseUrl = aiProviders.google_gemini.base_url.replace(/\/$/, '');
  try {
    const res = await fetch(
      `${baseUrl}/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: promptText }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: voiceId },
              },
            },
          },
        }),
        signal: AbortSignal.timeout(45000),
      },
    );
    if (!res.ok) {
      const errText = await res.text();
      return { ok: false, message: `Gemini TTS API error (${res.status}): ${errText.slice(0, 220)}` };
    }
    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }> };
      }>;
    };
    const inline = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!inline?.data) {
      return { ok: false, message: 'Gemini TTS tidak mengembalikan data audio.' };
    }

    // Gemini TTS returns raw PCM 24kHz 16-bit mono; wrap in WAV header so HTML5 <audio> plays it natively!
    const pcmBuffer = Buffer.from(inline.data, 'base64');
    const wavBuffer = pcmToWav(pcmBuffer, 24000, 1, 16);
    const durationSeconds = Math.round((pcmBuffer.length / (24000 * 2)) * 10) / 10;

    profile.connection_status = 'connected';
    profile.last_tested_at = new Date();

    return {
      ok: true,
      audioBase64: wavBuffer.toString('base64'),
      mimeType: 'audio/wav',
      durationSeconds,
      sampleRate: 24000,
      message: `Audio berhasil dibuat (${durationSeconds} detik).`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gagal menghubungi Gemini TTS API.',
    };
  }
}

function pcmToWav(pcm: Buffer, sampleRate: number, channels: number, bitDepth: number): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitDepth) / 8;
  const blockAlign = (channels * bitDepth) / 8;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitDepth, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
