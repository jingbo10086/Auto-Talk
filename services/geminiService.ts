
import { GoogleGenAI, Type, Modality } from "@google/genai";
import { AIResponse, PersonaConfig } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

export async function processLanguagePartnerResponse(
  userInput: string,
  persona: PersonaConfig,
  history: { role: 'user' | 'assistant', text: string }[],
  audioPart?: { data: string; mimeType: string } // 新增：可选的语音部分
): Promise<AIResponse> {
  const parts: any[] = [{ text: `User input text: "${userInput}"` }];
  
  // 如果提供了原始语音，将其加入 Prompt 提高识别和理解的准确度
  if (audioPart) {
    parts.push({
      inlineData: {
        data: audioPart.data,
        mimeType: audioPart.mimeType
      }
    });
    parts.push({ text: "Please use the provided audio as the primary source of truth for what the user said if it differs from the text transcription." });
  }

  const model = ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: [
      {
        role: 'user',
        parts: parts
      }
    ],
    config: {
      systemInstruction: `${persona.systemPrompt}\n\nCurrent Conversation Context: ${history.map(h => `${h.role}: ${h.text}`).join('\n')}\n\nYou are a language tutor. Always prioritize understanding the user's intent even if their grammar or speech recognition is slightly off. If audio is provided, listen to it carefully for pronunciation and nuances.`,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          role_status: { type: Type.STRING },
          current_persona: { type: Type.STRING },
          spoken_response: { type: Type.STRING },
          correction_data: {
            type: Type.OBJECT,
            properties: {
              has_error: { type: Type.BOOLEAN },
              original_text: { type: Type.STRING },
              corrected_text: { type: Type.STRING },
              explanation: { type: Type.STRING }
            },
            required: ['has_error', 'original_text', 'corrected_text', 'explanation']
          },
          suggested_reply: { type: Type.STRING }
        },
        required: ['role_status', 'current_persona', 'spoken_response', 'correction_data', 'suggested_reply']
      },
    },
  });

  const response = await model;
  try {
    return JSON.parse(response.text.trim()) as AIResponse;
  } catch (e) {
    console.error("Failed to parse AI response as JSON", e);
    throw new Error("Invalid response format from AI");
  }
}

export async function translateText(text: string): Promise<string> {
  const model = ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: `Translate the following English text to Chinese. Return ONLY the translation: "${text}"`,
  });
  const response = await model;
  return response.text.trim();
}

export async function generateSpeech(text: string, voiceName: string): Promise<ArrayBuffer> {
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash-preview-tts",
    contents: [{ parts: [{ text }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) throw new Error("No audio data returned");

  const binaryString = atob(base64Audio);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function decodeAudioPCM(
  buffer: ArrayBuffer,
  ctx: AudioContext,
  sampleRate: number = 24000,
  numChannels: number = 1
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(buffer);
  const frameCount = dataInt16.length / numChannels;
  const audioBuffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = audioBuffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return audioBuffer;
}
