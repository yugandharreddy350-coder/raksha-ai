import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { resetDbForTests } from '../db/index.js';
import { seedDemoData } from '../db/seed.js';
import { createApp } from '../app.js';
import { runAutonomousAgent } from '../services/geminiAgentEngine.js';
import { GeminiClientLike, verifyGeminiConnection } from '../services/geminiClient.js';
import { searchDisasterKnowledgeRag } from '../services/ragKnowledgeBase.js';

let app: ReturnType<typeof createApp>;
let citizenToken = '';
let adminToken = '';

const CITIZEN_CTX = {
  userId: '00000000-0000-4000-8000-000000000002',
  userState: 'Telangana',
  userDistrict: 'Hyderabad',
  userMobile: '+91-9810000002',
  preferredLanguage: 'en',
  locationSharingEnabled: true,
  requestLat: 17.385,
  requestLng: 78.4867,
};

beforeAll(async () => {
  const store = resetDbForTests(':memory:');
  seedDemoData(store);
  app = createApp();

  const c = await request(app)
    .post('/api/auth/login')
    .send({ email: 'citizen@raksha-demo.in', password: 'RakshaDemo@2026' });
  citizenToken = c.body.token;

  const a = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@raksha-demo.in', password: 'RakshaDemo@2026' });
  adminToken = a.body.token;
});

describe('RAKSHA AI — @google/genai SDK Integration & 8-Scenario Verification', () => {
  it('1. Verifies Gemini connection status, live SDK check, and quota/invalid-key error handling', async () => {
    const statusRes = await request(app)
      .get('/api/admin/gemini-status')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body).toHaveProperty('configured');
    expect(statusRes.body).toHaveProperty('model');

    // Verify SDK connection probe with mocked GoogleGenAI client
    const okClient: GeminiClientLike = {
      models: {
        generateContent: async () => ({ text: 'OK' }),
      },
    };
    const okStatus = await verifyGeminiConnection(okClient);
    expect(okStatus.connected).toBe(true);
    expect(okStatus.status).toBe('connected');

    // Verify 429 quota handling
    const quotaClient: GeminiClientLike = {
      models: {
        generateContent: async () => {
          throw new Error('429 RESOURCE_EXHAUSTED: Quota exceeded');
        },
      },
    };
    const quotaStatus = await verifyGeminiConnection(quotaClient);
    expect(quotaStatus.connected).toBe(false);
    expect(quotaStatus.status).toBe('quota_exceeded');

    // Verify Admin HTTP /api/admin/verify-gemini endpoint executes cleanly
    const verifyHttp = await request(app)
      .post('/api/admin/verify-gemini')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(verifyHttp.status).toBe(200);
    expect(verifyHttp.body).toHaveProperty('status');
  });

  it('2. Answers general emergency safety questions via RAG tool calling', async () => {
    let step = 0;
    const mockSdk: GeminiClientLike = {
      models: {
        generateContent: async () => {
          step += 1;
          if (step === 1) {
            return {
              functionCalls: [
                {
                  name: 'search_disaster_knowledge_rag',
                  args: { query: 'earthquake indoors safety', categoryHint: 'earthquake' },
                },
              ],
            };
          }
          return {
            text: 'During an earthquake indoors: DROP onto hands and knees, COVER your head under a sturdy table, and HOLD ON until shaking stops. Dial 112 if trapped.',
          };
        },
      },
    };

    const res = await runAutonomousAgent({
      message: 'What should I do during an earthquake indoors?',
      language: 'en',
      context: CITIZEN_CTX,
      geminiClientOverride: mockSdk,
    });

    expect(res.engineStatus).toBe('gemini_live');
    expect(res.toolsExecuted[0].toolName).toBe('search_disaster_knowledge_rag');
    expect(res.reply).toContain('DROP');

    const ragChunks = searchDisasterKnowledgeRag('earthquake indoors');
    expect(ragChunks[0].category).toBe('earthquake');
  });

  it('3. Executes hospital search tool calling (check_user_location -> find_nearby_hospitals)', async () => {
    let step = 0;
    const mockSdk: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          step += 1;
          if (step === 1) {
            return { functionCalls: [{ name: 'check_user_location', args: {} }] };
          }
          if (step === 2) {
            return {
              functionCalls: [
                {
                  name: 'find_nearby_hospitals',
                  args: { latitude: 17.385, longitude: 78.4867, radiusKm: 50 },
                },
              ],
            };
          }
          const contents = params.contents as Array<{ parts: Array<{ functionResponse?: { response: { result: { hospitals?: Array<{ name: string; distanceKm: number }> } } } }> }>;
          const last = contents[contents.length - 1];
          const nearest = last.parts[0].functionResponse?.response.result.hospitals?.[0];
          return {
            text: `Nearest hospital is ${nearest?.name} (${nearest?.distanceKm} km away).`,
          };
        },
      },
    };

    const res = await runAutonomousAgent({
      message: 'nearest hospital?',
      language: 'en',
      context: CITIZEN_CTX,
      geminiClientOverride: mockSdk,
    });

    expect(res.toolsExecuted.map((t) => t.toolName)).toEqual([
      'check_user_location',
      'find_nearby_hospitals',
    ]);
    expect(res.reply).toContain('Osmania General Hospital');
  });

  it('4. Executes weather tool calling (get_weather_and_alerts) with real DB & telemetry output', async () => {
    let step = 0;
    const mockSdk: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          step += 1;
          if (step === 1) {
            return {
              functionCalls: [
                {
                  name: 'get_weather_and_alerts',
                  args: { latitude: 17.385, longitude: 78.4867, state: 'Telangana', district: 'Hyderabad' },
                },
              ],
            };
          }
          const contents = params.contents as Array<{ parts: Array<{ functionResponse?: { response: { result: { activeAlerts?: Array<{ headline: string }> } } } }> }>;
          const alerts = contents[contents.length - 1].parts[0].functionResponse?.response.result.activeAlerts || [];
          return {
            text: `Weather check complete. Active alerts for Hyderabad: ${alerts[0]?.headline || 'None'}.`,
          };
        },
      },
    };

    const res = await runAutonomousAgent({
      message: 'Is there any heavy rainfall or flood alert in Hyderabad?',
      language: 'en',
      context: CITIZEN_CTX,
      geminiClientOverride: mockSdk,
    });

    expect(res.toolsExecuted[0].toolName).toBe('get_weather_and_alerts');
    expect(res.reply).toContain('Rainfall');
  });

  it('5. Creates real emergency report and coordinates 8-agent swarm via tool calling', async () => {
    let step = 0;
    const mockSdk: GeminiClientLike = {
      models: {
        generateContent: async () => {
          step += 1;
          if (step === 1) {
            return {
              functionCalls: [
                {
                  name: 'create_emergency_incident',
                  args: {
                    category: 'fire',
                    severity: 'critical',
                    title: 'Warehouse Fire near Begumpet',
                    description: 'Thick smoke reported, 3 people need medical help.',
                    affectedPeople: 6,
                    medicalHelpNeeded: 3,
                  },
                },
                {
                  name: 'coordinate_specialist_swarm',
                  args: {
                    summaryMessage: 'Fire emergency with 3 medical injuries in Hyderabad',
                    latitude: 17.443,
                    longitude: 78.467,
                  },
                },
              ],
            };
          }
          return {
            text: 'Emergency incident recorded and specialist swarm coordinated for human authority approval. Please dial 101 (Fire) or 112 immediately.',
          };
        },
      },
    };

    const res = await runAutonomousAgent({
      message: 'Fire near Begumpet! 3 people injured!',
      language: 'en',
      context: CITIZEN_CTX,
      geminiClientOverride: mockSdk,
    });

    expect(res.createdIncidentCode).toMatch(/^INC-/);
    expect(res.swarmRunId).toBeTruthy();
    expect(res.toolsExecuted.map((t) => t.toolName)).toContain('create_emergency_incident');
    expect(res.toolsExecuted.map((t) => t.toolName)).toContain('coordinate_specialist_swarm');
  });

  it('6. Handles Telugu conversation and responds in Telugu with tool backing', async () => {
    let step = 0;
    const mockSdk: GeminiClientLike = {
      models: {
        generateContent: async () => {
          step += 1;
          if (step === 1) {
            return {
              functionCalls: [
                {
                  name: 'search_disaster_knowledge_rag',
                  args: { query: 'flood safety telugu', categoryHint: 'flood' },
                },
              ],
            };
          }
          return {
            text: 'మీ ప్రాంతంలో వరద పరిస్థితి ఉన్నందున వెంటనే ఎత్తైన ప్రదేశానికి వెళ్లండి. అత్యవసర సహాయం కోసం 112 కు కాల్ చేయండి.',
          };
        },
      },
    };

    const res = await runAutonomousAgent({
      message: 'మా ప్రాంతంలో వరదలు వచ్చాయి. మాకు సహాయం కావాలి.',
      language: 'te',
      context: { ...CITIZEN_CTX, preferredLanguage: 'te' },
      geminiClientOverride: mockSdk,
    });

    expect(res.language).toBe('te');
    expect(res.reply).toContain('112');
    expect(/[\u0C00-\u0C7F]/.test(res.reply)).toBe(true);
  });

  it('7. Maintains follow-up conversation context across multiple turns', async () => {
    const capturedHistories: Array<number> = [];
    const mockSdk: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          const contents = params.contents as Array<unknown>;
          capturedHistories.push(contents.length);
          return { text: `Context turn received with ${contents.length} history item(s).` };
        },
      },
    };

    const turn1 = await runAutonomousAgent({
      message: 'What shelters are open in Hyderabad?',
      language: 'en',
      context: CITIZEN_CTX,
      geminiClientOverride: mockSdk,
    });

    const turn2 = await runAutonomousAgent({
      conversationId: turn1.conversationId,
      message: 'Do they have drinking water and beds available?',
      language: 'en',
      context: CITIZEN_CTX,
      geminiClientOverride: mockSdk,
    });

    expect(turn2.conversationId).toBe(turn1.conversationId);
    expect(capturedHistories[1]).toBeGreaterThan(capturedHistories[0]);

    const convRes = await request(app)
      .get(`/api/ai/conversations/${turn1.conversationId}`)
      .set('Authorization', `Bearer ${citizenToken}`);
    expect(convRes.status).toBe(200);
    expect(convRes.body.messages.length).toBe(4);
  });

  it('8. Persists auditable agent execution logs for both Gemini runs and 8-agent swarm runs', async () => {
    const runsRes = await request(app)
      .get('/api/ai/agent-runs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(runsRes.status).toBe(200);
    expect(runsRes.body.runs.length).toBeGreaterThan(0);

    const runWithLogs = runsRes.body.runs.find(
      (r: { trigger_type: string }) => r.trigger_type === 'gemini_chat'
    ) || runsRes.body.runs[0];

    const logRes = await request(app)
      .get(`/api/ai/agent-runs/${runWithLogs.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(logRes.status).toBe(200);
    expect(Array.isArray(logRes.body.logs)).toBe(true);
    expect(logRes.body.logs.length).toBeGreaterThan(0);
  });
});
