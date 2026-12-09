import { Content, FunctionCallingConfigMode, Part } from '@google/genai';
import { env } from '../config/env.js';
import { dbClient, dbSql } from '../db/client.js';
import {
  AgentToolContext,
  ExecutedToolTrace,
  GEMINI_FUNCTION_DECLARATIONS,
  OPENAI_TOOLS_SCHEMA,
  executeAgentTool,
} from './agentTools.js';
import { emitRealtimeEvent } from './external/notifications.js';
import {
  GeminiClientLike,
  classifyGeminiError,
  getActiveGeminiApiKey,
  getGeminiClient,
} from './geminiClient.js';

export interface AutonomousAgentInput {
  conversationId?: string | null;
  message: string;
  language: string;
  context: AgentToolContext;
  autoReportIfEmergency?: boolean;
  geminiClientOverride?: GeminiClientLike;
  fetchImpl?: typeof fetch;
}

export interface AutonomousAgentResponse {
  conversationId: string;
  reply: string;
  language: string;
  modelUsed: string;
  engineStatus: 'gemini_live' | 'fallback_llm_live' | 'no_llm_api_key' | 'quota_exceeded' | 'error';
  toolsExecuted: ExecutedToolTrace[];
  needsLocationPermission: boolean;
  createdIncidentCode: string | null;
  swarmRunId: string | null;
  agentRunId: string;
}

const LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  hi: 'Hindi (हिन्दी)',
  te: 'Telugu (తెలుగు)',
  ta: 'Tamil (தமிழ்)',
  kn: 'Kannada (ಕನ್ನಡ)',
  ml: 'Malayalam (മലയാളം)',
  mr: 'Marathi (मराठी)',
  bn: 'Bengali (বাংলা)',
  gu: 'Gujarati (ગુજરાતી)',
  pa: 'Punjabi (ਪੰਜਾਬੀ)',
  or: 'Odia (ଓଡ଼ିଆ)',
  ur: 'Urdu (اردو)',
  as: 'Assamese (অসমীয়া)',
};

function buildSystemPrompt(language: string, ctx: AgentToolContext, autoReport: boolean): string {
  const langName = LANGUAGE_LABELS[language] || 'English';
  return `You are **RAKSHA AI Assistant**, an intelligent, helpful, autonomous India-focused emergency response, disaster management & general safety AI assistant powered by Google Gemini.

USER CONTEXT:
- Profile State/District: ${ctx.userDistrict}, ${ctx.userState}
- Current UI Language Setting: ${langName} (${language})
- System Mode: ${env.appMode.toUpperCase()}
- Auto-create incident if user reports a clear emergency: ${autoReport ? 'YES' : 'ASK OR CREATE WHEN EXPLICITLY REPORTING'}

LANGUAGE RULE (CRITICAL):
- Detect the language of the user's message automatically.
- ALWAYS respond in the EXACT SAME LANGUAGE the user wrote in!
  * If the user asks in Telugu (తెలుగు), answer completely in Telugu.
  * If the user asks in Hindi (हिन्दी), answer completely in Hindi.
  * If the user asks in Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi, Odia, Urdu, or Assamese, answer completely in that language.
  * If the user asks in mixed-language (e.g., Tenglish like "maa area lo floods vachayi" or Hinglish like "mujhe hospital chahiye"), understand it accurately and answer clearly in the corresponding Indian language or simple clear bilingual phrasing matching their query (or ${langName} if unclear).
  * If the user asks in English, answer in English.

CORE CAPABILITIES & RULES:
1. Give real, genuinely helpful, direct answers to whatever the user asks — whether it is a general question, disaster preparedness question, medical first-aid question, weather check, hospital/shelter search, supply inquiry, or active emergency report. Understand short fragments ("nearest hospital?"), typos, and incomplete sentences naturally.
2. ALWAYS use your backend tools when real-time data, location, hospitals, shelters, weather, stock, routes, or incident actions are needed:
   - Before searching nearby hospitals, ambulances, fire stations, police stations, shelters, or weather, call \`check_user_location\` if coordinates are not already known in this conversation.
   - If \`check_user_location\` returns \`available: false\` and the user mentioned a city/locality/district, call \`geocode_indian_location\`; if no location was given, DO NOT invent hospitals or distances — ask a concise follow-up in their language asking them to enable GPS or tell you their city/locality.
   - For disaster SOPs or first aid, call \`search_disaster_knowledge_rag\` so your guidance is grounded in verified NDMA India / MoHFW protocols.
   - For supply needs ("food and water for 20 people"), call \`check_supply_inventory\` and (if user is requesting relief) \`create_supply_request\` or \`coordinate_specialist_swarm\`.
   - When the user reports an actual emergency, call \`create_emergency_incident\` and/or \`coordinate_specialist_swarm\` (which coordinates all 8 specialised backend emergency agents).
3. HONESTY & SAFETY CONSTRAINTS:
   - NEVER fabricate hospital names, phone numbers, bed counts, ambulance availability, weather alerts, or road clearances.
   - NEVER claim that rescue, police, or an ambulance has been dispatched unless a tool confirms an assignment. Always clearly tell users in life-threatening situations to dial **112** (India National Emergency) or **108** (Ambulance).
   - If the database is in DEMO MODE (\`isDemo: true\`), mention transparently that the shown records are demo references.`;
}

async function persistAgentRunTrace(params: {
  userId: string;
  message: string;
  reply: string;
  modelUsed: string;
  incidentId: string | null;
  toolsExecuted: ExecutedToolTrace[];
  status: 'completed' | 'failed';
}): Promise<string> {
  const runId = dbSql.newId();
  const now = dbSql.now();
  const agentsInvoked = ['GeminiCentralAgent', ...params.toolsExecuted.map((t) => `Tool:${t.toolName}`)];

  await dbClient.transaction(async (tx) => {
    await tx.execute(
      `INSERT INTO ai_agent_runs (
        id, trigger_type, user_id, incident_id, input_payload, output_payload,
        agents_invoked, requires_human_approval, approval_status, model_used, status, created_at, updated_at
      ) VALUES (?, 'gemini_chat', ?, ?, ?, ?, ?, ?, 'auto_completed', ?, ?, ?, ?)`,
      [
        runId,
        params.userId,
        params.incidentId,
        JSON.stringify({ message: params.message }),
        JSON.stringify({ reply: params.reply, toolsCount: params.toolsExecuted.length }),
        JSON.stringify(agentsInvoked),
        dbSql.boolParam(false),
        params.modelUsed,
        params.status,
        now,
        now,
      ]
    );

    await tx.execute(
      `INSERT INTO ai_agent_logs (
        id, run_id, agent_name, step_order, input_summary, output_summary, duration_ms, status, created_at, updated_at
      ) VALUES (?, ?, 'GeminiCentralAgent', 1, ?, ?, 0, ?, ?, ?)`,
      [
        dbSql.newId(),
        runId,
        JSON.stringify({ message: params.message }),
        JSON.stringify({ modelUsed: params.modelUsed, toolsExecuted: params.toolsExecuted.length }),
        params.status === 'completed' ? 'success' : 'error',
        now,
        now,
      ]
    );

    for (let idx = 0; idx < params.toolsExecuted.length; idx++) {
      const tool = params.toolsExecuted[idx];
      await tx.execute(
        `INSERT INTO ai_agent_logs (
          id, run_id, agent_name, step_order, input_summary, output_summary, duration_ms, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          dbSql.newId(),
          runId,
          tool.toolName,
          idx + 2,
          JSON.stringify(tool.args),
          JSON.stringify(tool.result),
          tool.durationMs,
          tool.success ? 'success' : 'error',
          now,
          now,
        ]
      );
    }
  });

  emitRealtimeEvent('ai:agent_run', {
    runId,
    triggerType: 'gemini_chat',
    modelUsed: params.modelUsed,
    agentsInvoked,
    createdAt: now,
  });

  return runId;
}

export async function runAutonomousAgent(input: AutonomousAgentInput): Promise<AutonomousAgentResponse> {
  const fetcher = input.fetchImpl || fetch;
  const now = dbSql.now();

  // 1. Load or create persistent conversation
  let conversationId = input.conversationId || '';
  if (conversationId) {
    const existingConv = await dbClient.queryOne<{ id: string }>(
      'SELECT id FROM ai_conversations WHERE id = ? AND user_id = ?',
      [conversationId, input.context.userId]
    );
    if (!existingConv) conversationId = '';
  }

  if (!conversationId) {
    conversationId = dbSql.newId();
    const title = input.message.slice(0, 60) + (input.message.length > 60 ? '...' : '');
    await dbClient.execute(
      `INSERT INTO ai_conversations (id, user_id, title, language, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [conversationId, input.context.userId, title, input.language, now, now]
    );
  }

  const historyRows = await dbClient.queryAll<{ role: 'user' | 'assistant'; content: string }>(
    `SELECT role, content FROM ai_messages
     WHERE conversation_id = ? AND role IN ('user', 'assistant')
     ORDER BY created_at ASC LIMIT 16`,
    [conversationId]
  );

  await dbClient.execute(
    `INSERT INTO ai_messages (id, conversation_id, role, content, created_at)
     VALUES (?, ?, 'user', ?, ?)`,
    [dbSql.newId(), conversationId, input.message, now]
  );

  const toolsExecuted: ExecutedToolTrace[] = [];
  let needsLocationPermission = false;
  let createdIncidentCode: string | null = null;
  let createdIncidentId: string | null = null;
  let swarmRunId: string | null = null;

  const trackToolEffects = (name: string, result: unknown) => {
    if (name === 'check_user_location' && result && typeof result === 'object') {
      if ((result as { available?: boolean }).available === false) {
        needsLocationPermission = true;
      }
    }
    if (name === 'create_emergency_incident' && result && typeof result === 'object') {
      const resObj = result as { incidentCode?: string; incidentId?: string };
      if (resObj.incidentCode) createdIncidentCode = resObj.incidentCode;
      if (resObj.incidentId) createdIncidentId = resObj.incidentId;
    }
    if (name === 'coordinate_specialist_swarm' && result && typeof result === 'object') {
      const rid = (result as { runId?: string }).runId;
      if (rid) swarmRunId = rid;
    }
  };

  const systemPrompt = buildSystemPrompt(
    input.language,
    input.context,
    Boolean(input.autoReportIfEmergency)
  );

  // 2. Primary Engine: Official @google/genai SDK Multi-Turn Function Calling Loop
  const sdkClient: GeminiClientLike | null =
    input.geminiClientOverride || (getActiveGeminiApiKey() ? (getGeminiClient() as unknown as GeminiClientLike) : null);

  if (sdkClient) {
    const contents: Content[] = historyRows.map((h) => ({
      role: h.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: h.content }],
    }));
    contents.push({ role: 'user', parts: [{ text: input.message }] });

    const MAX_TURNS = 6;
    let activeModel = env.geminiModel;
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      try {
        let resp;
        try {
          resp = await sdkClient.models.generateContent({
            model: activeModel,
            contents,
            config: {
              systemInstruction: systemPrompt,
              tools: [{ functionDeclarations: GEMINI_FUNCTION_DECLARATIONS }],
              toolConfig: {
                functionCallingConfig: { mode: FunctionCallingConfigMode.AUTO },
              },
              temperature: 0.2,
            },
          });
        } catch (firstErr) {
          const c = classifyGeminiError(firstErr);
          if (c.status === 'quota_exceeded' && activeModel !== 'gemini-3.5-flash-lite' && !input.geminiClientOverride) {
            activeModel = 'gemini-3.5-flash-lite';
            resp = await sdkClient.models.generateContent({
              model: activeModel,
              contents,
              config: {
                systemInstruction: systemPrompt,
                tools: [{ functionDeclarations: GEMINI_FUNCTION_DECLARATIONS }],
                toolConfig: {
                  functionCallingConfig: { mode: FunctionCallingConfigMode.AUTO },
                },
                temperature: 0.2,
              },
            });
          } else {
            throw firstErr;
          }
        }

        const parts = resp.candidates?.[0]?.content?.parts || [];
        const fnCallsFromParts = parts
          .filter((p) => p.functionCall?.name)
          .map((p) => ({ name: p.functionCall!.name!, args: p.functionCall!.args || {} }));
        const fnCalls =
          resp.functionCalls && resp.functionCalls.length > 0
            ? resp.functionCalls
                .filter((fc) => fc.name)
                .map((fc) => ({ name: fc.name!, args: fc.args || {} }))
            : fnCallsFromParts;

        if (fnCalls.length > 0) {
          contents.push({
            role: 'model',
            parts:
              parts.length > 0
                ? (parts as Part[])
                : (fnCalls.map((fc) => ({
                    functionCall: { name: fc.name, args: fc.args },
                  })) as Part[]),
          });

          const responseParts: Part[] = [];
          for (const fc of fnCalls) {
            const t0 = Date.now();
            let toolResult: unknown;
            let success = true;
            try {
              toolResult = await executeAgentTool(fc.name, fc.args, input.context);
              trackToolEffects(fc.name, toolResult);
            } catch (toolErr) {
              success = false;
              toolResult = { error: toolErr instanceof Error ? toolErr.message : 'Tool execution error' };
            }
            toolsExecuted.push({
              toolName: fc.name,
              args: fc.args,
              result: toolResult,
              durationMs: Date.now() - t0,
              success,
            });
            responseParts.push({
              functionResponse: {
                name: fc.name,
                response: { result: toolResult },
              },
            });
          }

          contents.push({ role: 'user', parts: responseParts });
          continue;
        }

        const textReply = (
          resp.text ||
          parts.map((p) => p.text || '').join('\n')
        ).trim();

        const finalReply =
          textReply ||
          'Emergency tools were executed, but no summary text was returned. For life-threatening emergencies in India, dial 112.';

        const modelUsed = `gemini-sdk:${activeModel}`;
        const agentRunId = await persistAgentRunTrace({
          userId: input.context.userId,
          message: input.message,
          reply: finalReply,
          modelUsed,
          incidentId: createdIncidentId,
          toolsExecuted,
          status: 'completed',
        });

        const doneAt = dbSql.now();
        await dbClient.execute(
          `INSERT INTO ai_messages (id, conversation_id, role, content, tool_calls, model_used, created_at)
           VALUES (?, ?, 'assistant', ?, ?, ?, ?)`,
          [dbSql.newId(), conversationId, finalReply, JSON.stringify(toolsExecuted), modelUsed, doneAt]
        );
        await dbClient.execute(
          'UPDATE ai_conversations SET last_run_id = ?, updated_at = ? WHERE id = ?',
          [swarmRunId || agentRunId, doneAt, conversationId]
        );

        return {
          conversationId,
          reply: finalReply,
          language: input.language,
          modelUsed,
          engineStatus: 'gemini_live',
          toolsExecuted,
          needsLocationPermission,
          createdIncidentCode,
          swarmRunId,
          agentRunId,
        };
      } catch (err) {
        const classified = classifyGeminiError(err);
        if (!env.aiFallbackApiKey || !env.aiFallbackBaseUrl) {
          const modelUsed = `gemini-sdk:${env.geminiModel}:${classified.status}`;
          const agentRunId = await persistAgentRunTrace({
            userId: input.context.userId,
            message: input.message,
            reply: classified.userMessage,
            modelUsed,
            incidentId: createdIncidentId,
            toolsExecuted,
            status: 'failed',
          });
          await dbClient.execute(
            `INSERT INTO ai_messages (id, conversation_id, role, content, tool_calls, model_used, created_at)
             VALUES (?, ?, 'assistant', ?, ?, ?, ?)`,
            [dbSql.newId(), conversationId, classified.userMessage, JSON.stringify(toolsExecuted), modelUsed, dbSql.now()]
          );

          return {
            conversationId,
            reply: classified.userMessage,
            language: input.language,
            modelUsed,
            engineStatus: classified.status === 'quota_exceeded' ? 'quota_exceeded' : 'error',
            toolsExecuted,
            needsLocationPermission,
            createdIncidentCode,
            swarmRunId,
            agentRunId,
          };
        }
        break;
      }
    }
  }

  // 3. Configurable OpenAI-Compatible Tool-Calling Fallback
  if (env.aiFallbackApiKey && env.aiFallbackBaseUrl) {
    type OAIMsg =
      | { role: 'system' | 'user' | 'assistant'; content: string | null; tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }> }
      | { role: 'tool'; tool_call_id: string; content: string };

    const messages: OAIMsg[] = [
      { role: 'system', content: systemPrompt },
      ...historyRows.map((h) => ({ role: h.role, content: h.content })),
      { role: 'user', content: input.message },
    ];

    const endpoint = `${env.aiFallbackBaseUrl.replace(/\/$/, '')}/chat/completions`;
    for (let turn = 0; turn < 6; turn++) {
      const resp = await fetcher(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.aiFallbackApiKey}`,
        },
        body: JSON.stringify({
          model: env.aiFallbackModel,
          temperature: 0.2,
          tools: OPENAI_TOOLS_SCHEMA,
          messages,
        }),
      });

      if (!resp.ok) break;
      const data = (await resp.json()) as {
        choices?: Array<{
          message?: {
            content?: string | null;
            tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>;
          };
        }>;
      };

      const msg = data.choices?.[0]?.message;
      if (!msg) break;

      if (msg.tool_calls && msg.tool_calls.length > 0) {
        messages.push({ role: 'assistant', content: msg.content || null, tool_calls: msg.tool_calls });
        for (const tc of msg.tool_calls) {
          let parsedArgs: Record<string, unknown> = {};
          try {
            parsedArgs = JSON.parse(tc.function.arguments || '{}');
          } catch {
            parsedArgs = {};
          }
          const t0 = Date.now();
          const toolResult = await executeAgentTool(tc.function.name, parsedArgs, input.context);
          trackToolEffects(tc.function.name, toolResult);
          toolsExecuted.push({
            toolName: tc.function.name,
            args: parsedArgs,
            result: toolResult,
            durationMs: Date.now() - t0,
            success: true,
          });
          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify(toolResult),
          });
        }
        continue;
      }

      const finalReply = (msg.content || '').trim();
      const modelUsed = `fallback:${env.aiFallbackModel}`;
      const agentRunId = await persistAgentRunTrace({
        userId: input.context.userId,
        message: input.message,
        reply: finalReply,
        modelUsed,
        incidentId: createdIncidentId,
        toolsExecuted,
        status: 'completed',
      });
      const doneAt = dbSql.now();
      await dbClient.execute(
        `INSERT INTO ai_messages (id, conversation_id, role, content, tool_calls, model_used, created_at)
         VALUES (?, ?, 'assistant', ?, ?, ?, ?)`,
        [dbSql.newId(), conversationId, finalReply, JSON.stringify(toolsExecuted), modelUsed, doneAt]
      );

      return {
        conversationId,
        reply: finalReply,
        language: input.language,
        modelUsed,
        engineStatus: 'fallback_llm_live',
        toolsExecuted,
        needsLocationPermission,
        createdIncidentCode,
        swarmRunId,
        agentRunId,
      };
    }
  }

  // 4. Honest Unconfigured LLM Notice (Never pretend or return static chatbot responses!)
  const locCheck = await executeAgentTool('check_user_location', {}, input.context);
  trackToolEffects('check_user_location', locCheck);
  toolsExecuted.push({
    toolName: 'check_user_location',
    args: {},
    result: locCheck,
    durationMs: 1,
    success: true,
  });

  const ragCheck = await executeAgentTool(
    'search_disaster_knowledge_rag',
    { query: input.message },
    input.context
  );
  toolsExecuted.push({
    toolName: 'search_disaster_knowledge_rag',
    args: { query: input.message },
    result: ragCheck,
    durationMs: 1,
    success: true,
  });

  const ragChunks = (ragCheck as { chunks?: Array<{ title: string; content: string }> }).chunks || [];
  const topGuidance =
    ragChunks[0]?.content ||
    'Dial 112 (India National Emergency) or 108 (Ambulance) immediately for urgent assistance.';

  const unconfiguredReply = [
    'GEMINI_API_KEY is not configured in the backend environment (.env or OS environment variable), so live Gemini conversational AI reasoning is currently inactive.',
    needsLocationPermission
      ? 'Location status: Live GPS permission is not enabled yet. Click "Enable GPS & Continue" to share coordinates.'
      : 'Location status: Permitted coordinates are available.',
    `Verified SOP Reference: ${topGuidance}`,
  ].join('\n\n');

  const agentRunId = await persistAgentRunTrace({
    userId: input.context.userId,
    message: input.message,
    reply: unconfiguredReply,
    modelUsed: 'unconfigured-no-api-key',
    incidentId: createdIncidentId,
    toolsExecuted,
    status: 'completed',
  });

  await dbClient.execute(
    `INSERT INTO ai_messages (id, conversation_id, role, content, tool_calls, model_used, created_at)
     VALUES (?, ?, 'assistant', ?, ?, 'unconfigured-no-api-key', ?)`,
    [dbSql.newId(), conversationId, unconfiguredReply, JSON.stringify(toolsExecuted), dbSql.now()]
  );

  return {
    conversationId,
    reply: unconfiguredReply,
    language: input.language,
    modelUsed: 'unconfigured-no-api-key',
    engineStatus: 'no_llm_api_key',
    toolsExecuted,
    needsLocationPermission,
    createdIncidentCode,
    swarmRunId,
    agentRunId,
  };
}
