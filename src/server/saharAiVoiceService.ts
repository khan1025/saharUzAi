import { GoogleGenAI } from '@google/genai';

function getAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function transcribeVoiceMessage(params: {
  audioBase64: string;
  mimeType: string;
  languageHint?: 'uz' | 'ru' | 'auto';
}): Promise<{
  success: boolean;
  transcript?: string;
  modelUsed?: string;
  detectedLanguage?: string;
  error?: string;
}> {
  const cleanB64 = String(params.audioBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanB64) {
    return { success: false, error: 'Ovozli xabar bo‘sh yoki noto‘g‘ri formatda' };
  }

  const ai = getAiClient();
  if (!ai) {
    return { success: false, error: 'Ovozni matnga o‘girish uchun GEMINI_API_KEY sozlanmagan' };
  }

  const mimeType = (params.mimeType || 'audio/webm').split(';')[0].trim();
  const prompt =
    params.languageHint === 'ru'
      ? 'Transkribiroyte eto golosovoe soobshchenie tochno na russkom/uzbekskom yazyke bez dopolnitelnykh kommentariev.'
      : 'Ushbu ovozli xabarni aniq matn (o‘zbekcha yoki ruscha, so‘zma-so‘z) ko‘rinishida yozib bering. Qo‘shimcha izoh qo‘shmang.';

  const candidateModels = ['gemini-3.5-transcribe', 'gemini-3.1-flash-lite'];
  let lastError = '';

  for (const model of candidateModels) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType, data: cleanB64 } },
              { text: prompt },
            ],
          },
        ],
      });
      const transcript = (response.text || '').trim();
      if (transcript) {
        return {
          success: true,
          transcript,
          modelUsed: model,
          detectedLanguage: /[а-яё]/i.test(transcript) && !/[oʻgʻo'g']/i.test(transcript) ? 'ru' : 'uz',
        };
      }
    } catch (err: any) {
      lastError = String(err?.message || 'STT error').slice(0, 180);
    }
  }

  return {
    success: false,
    error: `Ovozni aniqlab bo‘lmadi: ${lastError || 'Xizmat vaqtincha mavjud emas'}`,
  };
}

export async function synthesizeVoiceReply(params: {
  text: string;
  voiceName?: string;
}): Promise<{
  success: boolean;
  audioBase64?: string;
  mimeType?: string;
  modelUsed?: string;
  error?: string;
}> {
  const cleanText = String(params.text || '')
    .replace(/[*_`#>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900);

  if (!cleanText) {
    return { success: false, error: 'Ovozga aylantirish uchun matn kiritilmadi' };
  }

  const ai = getAiClient();
  if (!ai) {
    return { success: false, error: 'Ovozli javob uchun GEMINI_API_KEY sozlanmagan' };
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [{ role: 'user', parts: [{ text: cleanText }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: params.voiceName || 'Kore',
            },
          },
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    for (const part of parts) {
      if (part.inlineData?.data) {
        return {
          success: true,
          audioBase64: part.inlineData.data,
          mimeType: part.inlineData.mimeType || 'audio/wav',
          modelUsed: 'gemini-3.8-flash-lite-tts',
        };
      }
    }
    return { success: false, error: 'TTS modeli audio qaytarmadi' };
  } catch (err: any) {
    return {
      success: false,
      error: `Ovozli javob yaratishda xatolik: ${String(err?.message || 'TTS error').slice(0, 180)}`,
    };
  }
}
