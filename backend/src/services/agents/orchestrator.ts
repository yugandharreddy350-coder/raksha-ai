import { dbClient, dbSql } from '../../db/client.js';
import { emitRealtimeEvent } from '../external/notifications.js';
import { runEmergencyDetectionAgent } from './emergencyDetectionAgent.js';
import { runLocationIntelligenceAgent } from './locationIntelligenceAgent.js';
import { runWeatherMonitoringAgent } from './weatherMonitoringAgent.js';
import { runResourceManagementAgent } from './resourceManagementAgent.js';
import { runRouteOptimisationAgent } from './routeOptimisationAgent.js';
import { runRescueCoordinationAgent } from './rescueCoordinationAgent.js';
import { runCommunicationAgent } from './communicationAgent.js';
import { runLogisticsCoordinationAgent } from './logisticsCoordinationAgent.js';

export interface OrchestratorInput {
  triggerType: 'chat' | 'incident_analysis' | 'sos' | 'supply_request';
  userId: string;
  message: string;
  preferredLanguage: string;
  state: string;
  district: string;
  latitude?: number | null;
  longitude?: number | null;
  incidentId?: string | null;
  requestedQuantity?: number;
  reportedCategory?: string;
}

export async function runCentralOrchestrator(input: OrchestratorInput) {
  const runId = dbSql.newId();
  const startedAt = dbSql.now();
  const agentsInvoked: string[] = [];

  await dbClient.execute(
    `INSERT INTO ai_agent_runs (
      id, trigger_type, user_id, incident_id, input_payload, agents_invoked,
      requires_human_approval, approval_status, model_used, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, '[]', ?, 'auto_completed', 'pending', 'running', ?, ?)`,
    [
      runId,
      input.triggerType,
      input.userId,
      input.incidentId || null,
      JSON.stringify(input),
      dbSql.boolParam(false),
      startedAt,
      startedAt,
    ]
  );

  let stepOrder = 0;
  const logStep = async (agentName: string, inputSummary: unknown, outputSummary: unknown, durationMs: number) => {
    stepOrder += 1;
    agentsInvoked.push(agentName);
    const now = dbSql.now();
    await dbClient.execute(
      `INSERT INTO ai_agent_logs (id, run_id, agent_name, step_order, input_summary, output_summary, duration_ms, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'success', ?, ?)`,
      [
        dbSql.newId(),
        runId,
        agentName,
        stepOrder,
        JSON.stringify(inputSummary),
        JSON.stringify(outputSummary),
        durationMs,
        now,
        now,
      ]
    );
  };

  try {
    // 1 & 2. Run independent Location Intelligence & Weather Monitoring agents in parallel
    const tLocWeather = Date.now();
    const [locationIntel, weatherIntel] = await Promise.all([
      runLocationIntelligenceAgent({
        latitude: input.latitude,
        longitude: input.longitude,
        state: input.state,
        district: input.district,
      }),
      runWeatherMonitoringAgent({
        latitude: input.latitude,
        longitude: input.longitude,
        state: input.state,
        district: input.district,
      }),
    ]);
    const locWeatherMs = Date.now() - tLocWeather;
    await logStep(
      'LocationIntelligenceAgent',
      { lat: input.latitude, lng: input.longitude, state: input.state, district: input.district },
      {
        hospitalsFound: locationIntel.nearbyHospitals.length,
        servicesFound: locationIntel.nearbyServices.length,
        sheltersFound: locationIntel.nearbyShelters.length,
      },
      locWeatherMs
    );
    await logStep(
      'WeatherMonitoringAgent',
      { state: input.state, district: input.district },
      {
        available: weatherIntel.currentWeather.available,
        dataSource: weatherIntel.currentWeather.dataSource,
        riskLevel: weatherIntel.currentWeather.riskLevel,
        alertsCount: weatherIntel.activeAlerts.length,
      },
      locWeatherMs
    );

    const contextSummary = [
      `State: ${input.state}, District: ${input.district}`,
      `Coordinates provided: ${locationIntel.hasCoordinates ? `${input.latitude}, ${input.longitude}` : 'None'}`,
      `Nearby hospitals (${locationIntel.nearbyHospitals.length}): ${locationIntel.nearbyHospitals
        .slice(0, 3)
        .map((h) => `${h.name} (${h.distanceKm >= 0 ? `${h.distanceKm}km` : h.district}, phone: ${h.phone_number || 'unverified'})`)
        .join('; ')}`,
      `Weather: ${weatherIntel.riskSummary}`,
    ].join('\n');

    // 3. Emergency Detection Agent
    const tDetect = Date.now();
    const detection = await runEmergencyDetectionAgent({
      message: input.message,
      targetLanguage: input.preferredLanguage,
      latitude: input.latitude,
      longitude: input.longitude,
      state: input.state,
      district: input.district,
      contextSummary,
      reportedCategory: input.reportedCategory,
    });
    await logStep(
      'EmergencyDetectionAgent',
      { messageLength: input.message.length, preferredLanguage: input.preferredLanguage },
      {
        category: detection.classification.category,
        severity: detection.classification.severity,
        detectedLanguage: detection.classification.detectedLanguage,
        duplicateCode: detection.possibleDuplicateCode,
      },
      Date.now() - tDetect
    );

    // 4. Resource Management Agent (for supply or disaster incidents)
    const tRes = Date.now();
    const resourceIntel = await runResourceManagementAgent({
      requiredResources: detection.classification.requiredResources,
      requestedQuantity: input.requestedQuantity || Math.max(10, detection.classification.estimatedAffectedPeople * 2),
      state: input.state,
    });
    await logStep(
      'ResourceManagementAgent',
      { requiredResources: detection.classification.requiredResources, state: input.state },
      {
        matchedCount: resourceIntel.matchedItems.length,
        shortages: resourceIntel.shortages,
      },
      Date.now() - tRes
    );

    // 5. Rescue Coordination Agent (if emergency incident or critical/high severity)
    let rescueIntel = null;
    if (
      detection.classification.recommendedAction === 'create_incident' ||
      detection.classification.severity === 'critical' ||
      detection.classification.severity === 'high'
    ) {
      const tRescue = Date.now();
      rescueIntel = await runRescueCoordinationAgent({
        latitude: input.latitude,
        longitude: input.longitude,
        state: input.state,
        category: detection.classification.category,
      });
      await logStep(
        'RescueCoordinationAgent',
        { category: detection.classification.category, state: input.state },
        {
          recommendedResponders: rescueIntel.recommendedResponders.length,
          escalationsPending: rescueIntel.unacceptedEscalationsCount,
        },
        Date.now() - tRescue
      );
    }

    // 6. Logistics Coordination Agent
    const tLogi = Date.now();
    const logisticsIntel = await runLogisticsCoordinationAgent({
      matchedItems: resourceIntel.matchedItems,
      state: input.state,
    });
    await logStep(
      'LogisticsCoordinationAgent',
      { matchedItemsCount: resourceIntel.matchedItems.length },
      {
        proposedAllocations: logisticsIntel.proposedAllocations.length,
        availableVehicles: logisticsIntel.availableVehicles.length,
      },
      Date.now() - tLogi
    );

    // 7. Route Optimisation Agent (if coordinates + hospital or warehouse exist)
    let routeIntel = null;
    const targetHospital = locationIntel.nearbyHospitals[0];
    if (
      typeof input.latitude === 'number' &&
      typeof input.longitude === 'number' &&
      targetHospital
    ) {
      const tRoute = Date.now();
      routeIntel = await runRouteOptimisationAgent({
        originLat: input.latitude,
        originLng: input.longitude,
        destLat: targetHospital.latitude,
        destLng: targetHospital.longitude,
        vehicleType: detection.classification.medicalHelpNeeded ? 'ambulance' : 'relief_truck',
      });
      await logStep(
        'RouteOptimisationAgent',
        { destination: targetHospital.name },
        {
          distanceKm: routeIntel.distanceKm,
          durationMinutes: routeIntel.durationMinutes,
          hazardsCount: routeIntel.knownHazards.length,
          safetyConfidence: routeIntel.safetyConfidence,
        },
        Date.now() - tRoute
      );
    }

    const requiresHumanApproval =
      Boolean(rescueIntel?.requiresHumanApproval) || logisticsIntel.requiresHumanApproval;

    // 8. Communication Agent
    const tComm = Date.now();
    const communication = await runCommunicationAgent({
      language: input.preferredLanguage || detection.classification.detectedLanguage,
      baseReply: detection.classification.replyInUserLanguage,
      safetyInstructions: detection.classification.safetyInstructions,
      isLifeThreatening: detection.classification.isLifeThreatening,
      requiresHumanApproval,
    });
    await logStep(
      'CommunicationAgent',
      { language: communication.language },
      { instructionsCount: communication.conciseSafetyInstructions.length },
      Date.now() - tComm
    );

    const finalPayload = {
      runId,
      detection,
      locationIntelligence: {
        hasCoordinates: locationIntel.hasCoordinates,
        nearbyHospitals: locationIntel.nearbyHospitals.slice(0, 4),
        nearbyServices: locationIntel.nearbyServices.slice(0, 4),
        nearbyShelters: locationIntel.nearbyShelters.slice(0, 3),
      },
      weather: weatherIntel,
      resources: resourceIntel,
      rescue: rescueIntel,
      logistics: logisticsIntel,
      route: routeIntel
        ? {
            distanceKm: routeIntel.distanceKm,
            durationMinutes: routeIntel.durationMinutes,
            knownHazards: routeIntel.knownHazards,
            safetyConfidence: routeIntel.safetyConfidence,
            safetyDisclaimer: routeIntel.safetyDisclaimer,
            dataSource: routeIntel.dataSource,
          }
        : null,
      communication,
      requiresHumanApproval,
    };

    const finishedAt = dbSql.now();
    await dbClient.execute(
      `UPDATE ai_agent_runs
       SET output_payload = ?, agents_invoked = ?, requires_human_approval = ?,
           approval_status = ?, model_used = ?, status = 'completed', updated_at = ?
       WHERE id = ?`,
      [
        JSON.stringify(finalPayload),
        JSON.stringify(agentsInvoked),
        dbSql.boolParam(requiresHumanApproval),
        requiresHumanApproval ? 'pending_approval' : 'auto_completed',
        detection.classification.modelUsed,
        finishedAt,
        runId,
      ]
    );

    emitRealtimeEvent('ai:agent_run', {
      runId,
      triggerType: input.triggerType,
      category: detection.classification.category,
      severity: detection.classification.severity,
      requiresHumanApproval,
      agentsInvoked,
      createdAt: finishedAt,
    });

    return finalPayload;
  } catch (err) {
    await dbClient.execute(`UPDATE ai_agent_runs SET status = 'failed', updated_at = ? WHERE id = ?`, [
      dbSql.now(),
      runId,
    ]);
    throw err;
  }
}
