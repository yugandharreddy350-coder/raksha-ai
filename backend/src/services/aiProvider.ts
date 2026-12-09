import { Type } from '@google/genai';
import { env } from '../config/env.js';
import { getActiveGeminiApiKey, getGeminiClient } from './geminiClient.js';

export interface StructuredAiClassification {
  category:
    | 'flood'
    | 'fire'
    | 'earthquake'
    | 'cyclone'
    | 'landslide'
    | 'accident'
    | 'medical'
    | 'supply_disruption'
    | 'other';
  severity: 'critical' | 'high' | 'medium' | 'low';
  detectedLanguage: string;
  requiredResources: string[];
  estimatedAffectedPeople: number;
  medicalHelpNeeded: boolean;
  isLifeThreatening: boolean;
  missingDetails: string[];
  summary: string;
  safetyInstructions: string[];
  recommendedAction: 'create_incident' | 'request_supplies' | 'find_nearby_help' | 'safety_guidance';
  replyInUserLanguage: string;
  modelUsed: string;
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  te: 'Telugu',
  ta: 'Tamil',
  kn: 'Kannada',
  ml: 'Malayalam',
  mr: 'Marathi',
  bn: 'Bengali',
  gu: 'Gujarati',
  pa: 'Punjabi',
  or: 'Odia',
  ur: 'Urdu',
  as: 'Assamese',
};

export function detectScriptLanguage(text: string, fallbackLang = 'en'): string {
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn';
  if (/[\u0D00-\u0D7F]/.test(text)) return 'ml';
  if (/[\u0A80-\u0AFF]/.test(text)) return 'gu';
  if (/[\u0A00-\u0A7F]/.test(text)) return 'pa';
  if (/[\u0B00-\u0B7F]/.test(text)) return 'or';
  if (/[\u0600-\u06FF]/.test(text)) return 'ur';
  if (/[\u0980-\u09FF]/.test(text)) {
    return /ৰ|ৱ/.test(text) ? 'as' : 'bn';
  }
  if (/[\u0900-\u097F]/.test(text)) {
    return /ळ|आहे|माझ्या|पूर/.test(text) ? 'mr' : 'hi';
  }
  return fallbackLang;
}

function unconfiguredMetadataFallback(message: string, targetLanguage: string): StructuredAiClassification {
  const lower = message.toLowerCase();
  const detectedLang = detectScriptLanguage(message, targetLanguage);

  let category: StructuredAiClassification['category'] = 'other';
  if (/flood|waterlog|varada|వరద|बाढ़|வெள்ளம்|ಪ್ರವಾಹ|വെള്ളപ്പൊക്കം|पूर|বন্যা|પૂર|ਹੜ੍ਹ|ବନ୍ୟା|سیلاب|বানপানী/.test(lower)) {
    category = 'flood';
  } else if (/fire|burn|smoke|आग|అగ్ని|தீ/.test(lower)) {
    category = 'fire';
  } else if (/earthquake|tremor|भूकंप|భూకంపం/.test(lower)) {
    category = 'earthquake';
  } else if (/cyclone|storm|चक्रवात|తుఫాను/.test(lower)) {
    category = 'cyclone';
  } else if (/landslide|भूस्खलन/.test(lower)) {
    category = 'landslide';
  } else if (/accident|crash|collision|दुर्घटना|ప్రమాదం/.test(lower)) {
    category = 'accident';
  } else if (/ambulance|hospital|medical|injur|एम्बुलेंस|अस्पताल|ఆసుపత్రి|அவசர/.test(lower)) {
    category = 'medical';
  } else if (/food|water|rice|medicine|supplies|खाना|पानी|ఆహారం|నీరు/.test(lower)) {
    category = 'supply_disruption';
  }

  return {
    category,
    severity: category === 'fire' || category === 'earthquake' ? 'critical' : 'high',
    detectedLanguage: detectedLang,
    requiredResources: ['assessment'],
    estimatedAffectedPeople: 1,
    medicalHelpNeeded: category === 'medical' || category === 'accident',
    isLifeThreatening: category === 'fire' || category === 'earthquake',
    missingDetails: [],
    summary: `Structured triage record (${category}) queued; GEMINI_API_KEY not configured for LLM narrative analysis.`,
    safetyInstructions: [
      'Dial 112 (India National Emergency) or 108 (Ambulance) immediately for urgent emergencies.',
    ],
    recommendedAction: 'create_incident',
    replyInUserLanguage:
      'GEMINI_API_KEY is not configured in the backend environment. Emergency record metadata was saved; please dial 112 for immediate life-safety assistance.',
    modelUsed: 'unconfigured-no-gemini-key',
  };
}

export async function runStructuredAiAnalysis(params: {
  message: string;
  targetLanguage: string;
  contextSummary: string;
}): Promise<StructuredAiClassification> {
  const { message, targetLanguage, contextSummary } = params;
  const langName = LANGUAGE_NAMES[targetLanguage] || 'English';

  const systemPrompt = `You are RAKSHA AI's structured emergency triage analyst for India.
RULES:
- NEVER invent hospital names, phone numbers, ambulance availability, or weather alerts.
- NEVER claim rescue or ambulance is dispatched unless verified in context.
- For life-threatening situations, prioritize dialing 112 (India National Emergency) or 108/101.
- Write replyInUserLanguage and safetyInstructions in ${langName} (${targetLanguage}).
- Return STRICT JSON matching the schema.

Verified system context:
${contextSummary}`;

  // 1. Primary: Official Google Gen AI JavaScript SDK (@google/genai)
  if (getActiveGeminiApiKey()) {
    const client = getGeminiClient();
    if (client) {
      try {
        const resp = await client.models.generateContent({
          model: env.geminiModel,
          contents: message,
          config: {
            systemInstruction: systemPrompt,
            temperature: 0.2,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                category: {
                  type: Type.STRING,
                  enum: [
                    'flood',
                    'fire',
                    'earthquake',
                    'cyclone',
                    'landslide',
                    'accident',
                    'medical',
                    'supply_disruption',
                    'other',
                  ],
                },
                severity: { type: Type.STRING, enum: ['critical', 'high', 'medium', 'low'] },
                detectedLanguage: { type: Type.STRING },
                requiredResources: { type: Type.ARRAY, items: { type: Type.STRING } },
                estimatedAffectedPeople: { type: Type.INTEGER },
                medicalHelpNeeded: { type: Type.BOOLEAN },
                isLifeThreatening: { type: Type.BOOLEAN },
                missingDetails: { type: Type.ARRAY, items: { type: Type.STRING } },
                summary: { type: Type.STRING },
                safetyInstructions: { type: Type.ARRAY, items: { type: Type.STRING } },
                recommendedAction: {
                  type: Type.STRING,
                  enum: ['create_incident', 'request_supplies', 'find_nearby_help', 'safety_guidance'],
                },
                replyInUserLanguage: { type: Type.STRING },
              },
              required: [
                'category',
                'severity',
                'detectedLanguage',
                'requiredResources',
                'estimatedAffectedPeople',
                'medicalHelpNeeded',
                'isLifeThreatening',
                'summary',
                'safetyInstructions',
                'recommendedAction',
                'replyInUserLanguage',
              ],
            },
          },
        });

        const rawText = resp.text;
        if (rawText) {
          const parsed = JSON.parse(rawText) as Omit<StructuredAiClassification, 'modelUsed'>;
          return {
            ...parsed,
            missingDetails: parsed.missingDetails || [],
            modelUsed: `gemini-sdk:${env.geminiModel}`,
          };
        }
      } catch {
        // Fall through to fallback provider if configured
      }
    }
  }

  // 2. Configurable OpenAI-compatible fallback provider
  if (env.aiFallbackApiKey && env.aiFallbackBaseUrl) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const resp = await fetch(`${env.aiFallbackBaseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.aiFallbackApiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: env.aiFallbackModel,
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: message },
          ],
        }),
      });
      clearTimeout(timer);

      if (resp.ok) {
        const data = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = data.choices?.[0]?.message?.content;
        if (raw) {
          const parsed = JSON.parse(raw) as Omit<StructuredAiClassification, 'modelUsed'>;
          return {
            ...parsed,
            missingDetails: parsed.missingDetails || [],
            modelUsed: `fallback:${env.aiFallbackModel}`,
          };
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  return unconfiguredMetadataFallback(message, targetLanguage);
}
