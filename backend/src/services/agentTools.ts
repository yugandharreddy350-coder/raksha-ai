import { FunctionDeclaration, Type } from '@google/genai';
import { env } from '../config/env.js';
import { dbClient, dbSql } from '../db/client.js';
import {
  EmergencyIncidentRecord,
  EmergencyServiceRecord,
  HospitalRecord,
  InventoryRecord,
  ShelterRecord,
  WeatherAlertRecord,
} from '../db/types.js';
import { runCentralOrchestrator } from './agents/orchestrator.js';
import { geocodeLocation } from './external/nominatim.js';
import { emitRealtimeEvent, notifyUsersByRole } from './external/notifications.js';
import { fetchCurrentWeather } from './external/openWeather.js';
import { calculateSafeRoute } from './external/osrm.js';
import { haversineDistanceKm } from './geo.js';
import { searchDisasterKnowledgeRag } from './ragKnowledgeBase.js';

export interface AgentToolContext {
  userId: string;
  userState: string;
  userDistrict: string;
  userMobile: string;
  preferredLanguage: string;
  locationSharingEnabled: boolean;
  requestLat: number | null;
  requestLng: number | null;
}

export interface ExecutedToolTrace {
  toolName: string;
  args: Record<string, unknown>;
  result: unknown;
  durationMs: number;
  success: boolean;
}

export const GEMINI_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'check_user_location',
    description:
      'Checks whether the user has permitted and shared live GPS or manual coordinates. Always call this before searching nearby hospitals, shelters, emergency services, or weather when coordinates are not already known.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'geocode_indian_location',
    description:
      'Converts an Indian city, town, locality, or district name into latitude/longitude coordinates using OpenStreetMap Nominatim when GPS is unavailable.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        placeQuery: {
          type: Type.STRING,
          description: 'Locality, city, or district name in India (e.g. "Vijayawada, Andhra Pradesh")',
        },
      },
      required: ['placeQuery'],
    },
  },
  {
    name: 'find_nearby_hospitals',
    description:
      'Finds hospitals in the database sorted by real distance from coordinates or filtered by state/district.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        latitude: { type: Type.NUMBER },
        longitude: { type: Type.NUMBER },
        state: { type: Type.STRING },
        district: { type: Type.STRING },
        radiusKm: { type: Type.NUMBER },
      },
    },
  },
  {
    name: 'find_nearby_emergency_services',
    description:
      'Finds ambulance hubs, fire stations, and police stations near coordinates or in a state/district.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        serviceType: {
          type: Type.STRING,
          enum: ['all', 'ambulance', 'fire_station', 'police_station'],
        },
        latitude: { type: Type.NUMBER },
        longitude: { type: Type.NUMBER },
        state: { type: Type.STRING },
        district: { type: Type.STRING },
      },
    },
  },
  {
    name: 'find_nearby_shelters',
    description:
      'Finds disaster relief camps and emergency shelters with bed, food, and water availability.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        latitude: { type: Type.NUMBER },
        longitude: { type: Type.NUMBER },
        state: { type: Type.STRING },
        district: { type: Type.STRING },
      },
    },
  },
  {
    name: 'get_weather_and_alerts',
    description:
      'Retrieves current weather conditions and active regional weather/flood alerts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        latitude: { type: Type.NUMBER },
        longitude: { type: Type.NUMBER },
        state: { type: Type.STRING },
        district: { type: Type.STRING },
      },
    },
  },
  {
    name: 'check_supply_inventory',
    description:
      'Checks real available relief stock (water, food, medicine, blankets, rescue kits) across regional warehouses.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        itemCategory: {
          type: Type.STRING,
          description: 'Optional category such as water, food, medicine, shelter, rescue',
        },
        state: { type: Type.STRING },
      },
    },
  },
  {
    name: 'calculate_safe_route',
    description:
      'Calculates OSRM road route between origin and destination and checks active flood zones or blocked roads.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        originLat: { type: Type.NUMBER },
        originLng: { type: Type.NUMBER },
        destLat: { type: Type.NUMBER },
        destLng: { type: Type.NUMBER },
        vehicleType: { type: Type.STRING },
      },
      required: ['originLat', 'originLng', 'destLat', 'destLng'],
    },
  },
  {
    name: 'create_emergency_incident',
    description:
      'Creates a real emergency incident report in the database, checks proximity duplicates, and notifies authorised responders/administrators. Use ONLY when the user reports an actual emergency or confirms creating a report.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          enum: ['flood', 'fire', 'earthquake', 'cyclone', 'landslide', 'accident', 'medical', 'supply_disruption', 'other'],
        },
        severity: {
          type: Type.STRING,
          enum: ['critical', 'high', 'medium', 'low'],
        },
        title: { type: Type.STRING },
        description: { type: Type.STRING },
        latitude: { type: Type.NUMBER },
        longitude: { type: Type.NUMBER },
        address: { type: Type.STRING },
        state: { type: Type.STRING },
        district: { type: Type.STRING },
        affectedPeople: { type: Type.INTEGER },
        medicalHelpNeeded: { type: Type.INTEGER },
        isSos: { type: Type.BOOLEAN },
      },
      required: ['category', 'severity', 'description'],
    },
  },
  {
    name: 'create_supply_request',
    description:
      'Submits an official relief supply request (drinking water, food packets, medicines, blankets) to suppliers and disaster administrators.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        itemCategory: { type: Type.STRING },
        itemName: { type: Type.STRING },
        quantityRequested: { type: Type.INTEGER },
        unit: { type: Type.STRING },
        priority: { type: Type.STRING, enum: ['critical', 'high', 'medium', 'low'] },
        deliveryAddress: { type: Type.STRING },
        state: { type: Type.STRING },
        district: { type: Type.STRING },
      },
      required: ['itemCategory', 'itemName', 'quantityRequested', 'deliveryAddress'],
    },
  },
  {
    name: 'get_my_incidents',
    description:
      'Lists emergency incidents previously reported by the current user, including incident codes and live lifecycle statuses.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'search_disaster_knowledge_rag',
    description:
      'Retrieves verified NDMA India disaster SOPs, medical first-aid steps, and official helpline numbers.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
        categoryHint: { type: Type.STRING },
      },
      required: ['query'],
    },
  },
  {
    name: 'coordinate_specialist_swarm',
    description:
      'Runs the 8-agent backend emergency swarm orchestrator (Detection, Location, Weather, Resource, Route, Rescue, Communication, Logistics) and logs an auditable run requiring human approval for dispatches.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        summaryMessage: { type: Type.STRING },
        latitude: { type: Type.NUMBER },
        longitude: { type: Type.NUMBER },
        incidentId: { type: Type.STRING },
        requestedQuantity: { type: Type.INTEGER },
      },
      required: ['summaryMessage'],
    },
  },
];

export const OPENAI_TOOLS_SCHEMA = GEMINI_FUNCTION_DECLARATIONS.map((fn) => ({
  type: 'function' as const,
  function: {
    name: fn.name,
    description: fn.description,
    parameters: fn.parameters,
  },
}));

export async function executeAgentTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: AgentToolContext
): Promise<unknown> {
  switch (toolName) {
    case 'check_user_location': {
      if (typeof ctx.requestLat === 'number' && typeof ctx.requestLng === 'number') {
        return {
          available: true,
          permissionGranted: true,
          source: 'live_request_gps',
          latitude: ctx.requestLat,
          longitude: ctx.requestLng,
          profileState: ctx.userState,
          profileDistrict: ctx.userDistrict,
        };
      }
      if (ctx.locationSharingEnabled) {
        const saved = await dbClient.queryOne<{
          latitude: number;
          longitude: number;
          source: string;
          address_label: string | null;
          state: string | null;
          district: string | null;
          updated_at: string;
        }>(
          `SELECT latitude, longitude, source, address_label, state, district, updated_at
           FROM user_locations WHERE user_id = ? AND is_active = ${dbSql.boolLit(true)}
           ORDER BY updated_at DESC LIMIT 1`,
          [ctx.userId]
        );
        if (saved) {
          return {
            available: true,
            permissionGranted: true,
            source: saved.source,
            latitude: saved.latitude,
            longitude: saved.longitude,
            addressLabel: saved.address_label,
            state: saved.state || ctx.userState,
            district: saved.district || ctx.userDistrict,
            updatedAt: saved.updated_at,
          };
        }
      }
      return {
        available: false,
        permissionGranted: ctx.locationSharingEnabled,
        profileState: ctx.userState,
        profileDistrict: ctx.userDistrict,
        instruction:
          'User has not shared live GPS coordinates yet. Ask them to click Enable GPS or tell you their city/locality/district so you can geocode or filter by district.',
      };
    }

    case 'geocode_indian_location': {
      const q = String(args.placeQuery || '').trim();
      if (!q) return { found: false, error: 'placeQuery is required' };
      const geo = await geocodeLocation(q);
      if (!geo) {
        return {
          found: false,
          message: 'Nominatim could not resolve that place name or is unreachable. Ask user for district/state or exact coordinates.',
        };
      }
      return { found: true, ...geo };
    }

    case 'find_nearby_hospitals': {
      const lat = typeof args.latitude === 'number' ? args.latitude : ctx.requestLat;
      const lng = typeof args.longitude === 'number' ? args.longitude : ctx.requestLng;
      const radiusKm = typeof args.radiusKm === 'number' ? args.radiusKm : 100;
      const state = typeof args.state === 'string' ? args.state : undefined;
      const district = typeof args.district === 'string' ? args.district : undefined;

      const hospitals = await dbClient.queryAll<HospitalRecord>('SELECT * FROM hospitals');
      if (typeof lat === 'number' && typeof lng === 'number') {
        const ranked = hospitals
          .map((h) => ({
            id: h.id,
            name: h.name,
            address: h.address,
            state: h.state,
            district: h.district,
            phoneNumber: h.phone_number,
            emergencyDepartmentAvailable: Boolean(h.emergency_department_available),
            availableBeds: h.available_beds,
            isVerified: Boolean(h.is_verified),
            isDemo: Boolean(h.is_demo),
            distanceKm: haversineDistanceKm(lat, lng, h.latitude, h.longitude),
          }))
          .filter((h) => h.distanceKm <= radiusKm)
          .sort((a, b) => a.distanceKm - b.distanceKm)
          .slice(0, 6);
        return { mode: env.appMode, searchType: 'coordinates', hospitals: ranked };
      }

      const filtered = hospitals
        .filter(
          (h) =>
            (!state || h.state.toLowerCase().includes(state.toLowerCase())) &&
            (!district || h.district.toLowerCase().includes(district.toLowerCase()))
        )
        .slice(0, 6)
        .map((h) => ({
          id: h.id,
          name: h.name,
          address: h.address,
          state: h.state,
          district: h.district,
          phoneNumber: h.phone_number,
          availableBeds: h.available_beds,
          isVerified: Boolean(h.is_verified),
          isDemo: Boolean(h.is_demo),
          distanceKm: null,
        }));
      return {
        mode: env.appMode,
        searchType: 'region_filter',
        hospitals: filtered,
        note: 'Distances unavailable without GPS coordinates.',
      };
    }

    case 'find_nearby_emergency_services': {
      const stype = typeof args.serviceType === 'string' ? args.serviceType : 'all';
      const lat = typeof args.latitude === 'number' ? args.latitude : ctx.requestLat;
      const lng = typeof args.longitude === 'number' ? args.longitude : ctx.requestLng;
      const services = await dbClient.queryAll<EmergencyServiceRecord>('SELECT * FROM emergency_services');

      const filtered =
        stype === 'all' ? services : services.filter((s) => s.service_type === stype);

      const mapped = filtered.map((s) => ({
        id: s.id,
        serviceType: s.service_type,
        name: s.name,
        address: s.address,
        state: s.state,
        district: s.district,
        phoneNumber: s.phone_number,
        availabilityStatus: s.availability_status,
        isVerified: Boolean(s.is_verified),
        isDemo: Boolean(s.is_demo),
        distanceKm:
          typeof lat === 'number' && typeof lng === 'number'
            ? haversineDistanceKm(lat, lng, s.latitude, s.longitude)
            : null,
      }));
      if (typeof lat === 'number' && typeof lng === 'number') {
        mapped.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
      }
      return {
        mode: env.appMode,
        services: mapped.slice(0, 8),
        officialNumbers: { nationalEmergency: '112', ambulance: '108', fire: '101', police: '100' },
      };
    }

    case 'find_nearby_shelters': {
      const lat = typeof args.latitude === 'number' ? args.latitude : ctx.requestLat;
      const lng = typeof args.longitude === 'number' ? args.longitude : ctx.requestLng;
      const shelters = await dbClient.queryAll<ShelterRecord>('SELECT * FROM shelters');
      const mapped = shelters.map((sh) => ({
        id: sh.id,
        name: sh.name,
        address: sh.address,
        state: sh.state,
        district: sh.district,
        capacity: sh.capacity,
        availableBeds: sh.available_beds,
        foodAvailable: Boolean(sh.food_available),
        waterAvailable: Boolean(sh.water_available),
        contactPhone: sh.contact_phone,
        isDemo: Boolean(sh.is_demo),
        distanceKm:
          typeof lat === 'number' && typeof lng === 'number'
            ? haversineDistanceKm(lat, lng, sh.latitude, sh.longitude)
            : null,
      }));
      if (typeof lat === 'number' && typeof lng === 'number') {
        mapped.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
      }
      return { mode: env.appMode, shelters: mapped.slice(0, 5) };
    }

    case 'get_weather_and_alerts': {
      const lat = typeof args.latitude === 'number' ? args.latitude : ctx.requestLat;
      const lng = typeof args.longitude === 'number' ? args.longitude : ctx.requestLng;
      const state = typeof args.state === 'string' ? args.state : ctx.userState;
      const district = typeof args.district === 'string' ? args.district : ctx.userDistrict;
      const currentWeather = await fetchCurrentWeather(lat, lng);
      const alerts = await dbClient.queryAll<WeatherAlertRecord>(
        'SELECT * FROM weather_alerts WHERE LOWER(state) = LOWER(?) OR LOWER(district) = LOWER(?) ORDER BY fetched_at DESC LIMIT 5',
        [state, district]
      );
      return { currentWeather, activeAlerts: alerts };
    }

    case 'check_supply_inventory': {
      const cat = typeof args.itemCategory === 'string' ? args.itemCategory.toLowerCase() : '';
      const state = typeof args.state === 'string' ? args.state : ctx.userState;
      const items = await dbClient.queryAll<InventoryRecord>(
        `SELECT i.*, w.name as warehouse_name, w.state, w.district
         FROM inventory i
         JOIN warehouses w ON w.id = i.warehouse_id
         WHERE w.is_active = ${dbSql.boolLit(true)}
         ORDER BY CASE WHEN LOWER(w.state) = LOWER(?) THEN 0 ELSE 1 END, i.quantity_available DESC`,
        [state]
      );

      const filtered = cat
        ? items.filter(
            (i) =>
              i.item_category.toLowerCase().includes(cat) ||
              i.item_name.toLowerCase().includes(cat)
          )
        : items;

      return {
        mode: env.appMode,
        items: filtered.slice(0, 10).map((i) => ({
          inventoryId: i.id,
          itemName: i.item_name,
          category: i.item_category,
          unit: i.unit,
          quantityAvailable: i.quantity_available,
          quantityReserved: i.quantity_reserved,
          warehouseName: i.warehouse_name,
          district: i.district,
          state: i.state,
        })),
      };
    }

    case 'calculate_safe_route': {
      const route = await calculateSafeRoute({
        originLat: Number(args.originLat),
        originLng: Number(args.originLng),
        destLat: Number(args.destLat),
        destLng: Number(args.destLng),
        vehicleType: typeof args.vehicleType === 'string' ? args.vehicleType : 'relief_truck',
      });
      return {
        distanceKm: route.distanceKm,
        durationMinutes: route.durationMinutes,
        knownHazards: route.knownHazards,
        safetyConfidence: route.safetyConfidence,
        safetyDisclaimer: route.safetyDisclaimer,
        dataSource: route.dataSource,
      };
    }

    case 'create_emergency_incident': {
      const id = dbSql.newId();
      const now = dbSql.now();
      const code = `INC-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
      const category = String(args.category || 'other');
      const severity = String(args.severity || 'high');
      const title = String(args.title || `AI-Assisted ${category.toUpperCase()} Report`);
      const description = String(args.description || 'Emergency reported via RAKSHA AI Assistant');
      const lat = typeof args.latitude === 'number' ? args.latitude : ctx.requestLat;
      const lng = typeof args.longitude === 'number' ? args.longitude : ctx.requestLng;
      const state = typeof args.state === 'string' ? args.state : ctx.userState;
      const district = typeof args.district === 'string' ? args.district : ctx.userDistrict;
      const affectedPeople = typeof args.affectedPeople === 'number' ? Math.max(1, args.affectedPeople) : 1;
      const medicalHelpNeeded = typeof args.medicalHelpNeeded === 'number' ? Math.max(0, args.medicalHelpNeeded) : 0;
      const isSos = Boolean(args.isSos);

      let duplicateCode: string | null = null;
      let duplicateId: string | null = null;
      if (typeof lat === 'number' && typeof lng === 'number') {
        const cutoff = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
        const recent = await dbClient.queryAll<Pick<EmergencyIncidentRecord, 'id' | 'incident_code' | 'latitude' | 'longitude'>>(
          `SELECT id, incident_code, latitude, longitude FROM emergency_incidents WHERE status != 'resolved' AND created_at >= ? AND category = ?`,
          [cutoff, category]
        );
        for (const row of recent) {
          if (typeof row.latitude === 'number' && typeof row.longitude === 'number') {
            if (haversineDistanceKm(lat, lng, row.latitude, row.longitude) <= 2.0) {
              duplicateId = row.id;
              duplicateCode = row.incident_code;
              break;
            }
          }
        }
      }

      await dbClient.transaction(async (tx) => {
        await tx.execute(
          `INSERT INTO emergency_incidents (
            id, incident_code, reporter_id, category, severity, status, title, description,
            latitude, longitude, address, state, district, affected_people, medical_help_needed,
            required_assistance, contact_phone, is_sos, is_verified, duplicate_of, is_demo, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'reported', ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            code,
            ctx.userId,
            category,
            severity,
            title,
            description,
            lat,
            lng,
            typeof args.address === 'string' ? args.address : null,
            state,
            district,
            affectedPeople,
            medicalHelpNeeded,
            ctx.userMobile,
            dbSql.boolParam(isSos),
            dbSql.boolParam(false),
            duplicateId,
            dbSql.boolParam(env.appMode === 'demo'),
            now,
            now,
          ]
        );

        await tx.execute(
          `INSERT INTO incident_updates (id, incident_id, actor_id, previous_status, new_status, note, created_at, updated_at)
           VALUES (?, ?, ?, NULL, 'reported', 'Created via RAKSHA AI Assistant tool call.', ?, ?)`,
          [dbSql.newId(), id, ctx.userId, now, now]
        );
      });

      await notifyUsersByRole(['admin', 'responder'], {
        title: `AI Assistant Incident: ${code}`,
        message: `${category.toUpperCase()} (${severity}) in ${district}, ${state}.`,
        category: isSos ? 'sos' : 'incident',
        relatedEntityType: 'emergency_incidents',
        relatedEntityId: id,
      });

      const created = await dbClient.queryOne('SELECT * FROM emergency_incidents WHERE id = ?', [id]);
      emitRealtimeEvent('incident:created', created);

      return {
        created: true,
        incidentId: id,
        incidentCode: code,
        status: 'reported',
        possibleDuplicateCode: duplicateCode,
        note: 'Incident saved in database and administrators alerted. Official dispatch still requires 112/authority confirmation.',
      };
    }

    case 'create_supply_request': {
      const id = dbSql.newId();
      const now = dbSql.now();
      const itemCategory = String(args.itemCategory || 'food');
      const itemName = String(args.itemName || 'Essential Relief Supplies');
      const quantityRequested = Math.max(1, Number(args.quantityRequested || 10));
      const unit = String(args.unit || 'units');
      const priority = String(args.priority || 'high');
      const deliveryAddress = String(args.deliveryAddress || `${ctx.userDistrict}, ${ctx.userState}`);
      const state = typeof args.state === 'string' ? args.state : ctx.userState;
      const district = typeof args.district === 'string' ? args.district : ctx.userDistrict;

      await dbClient.execute(
        `INSERT INTO supply_requests (
          id, requester_id, item_category, item_name, quantity_requested, unit, priority,
          delivery_address, latitude, longitude, state, district, status, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
        [
          id,
          ctx.userId,
          itemCategory,
          itemName,
          quantityRequested,
          unit,
          priority,
          deliveryAddress,
          ctx.requestLat,
          ctx.requestLng,
          state,
          district,
          dbSql.boolParam(env.appMode === 'demo'),
          now,
          now,
        ]
      );

      await notifyUsersByRole(['admin', 'supplier'], {
        title: `AI Supply Request: ${itemName}`,
        message: `${quantityRequested} ${unit} requested for ${deliveryAddress}.`,
        category: 'supply',
        relatedEntityType: 'supply_requests',
        relatedEntityId: id,
      });

      return {
        created: true,
        supplyRequestId: id,
        itemName,
        quantityRequested,
        unit,
        status: 'pending',
      };
    }

    case 'get_my_incidents': {
      const rows = await dbClient.queryAll(
        `SELECT id, incident_code, category, severity, status, title, district, state, created_at
         FROM emergency_incidents WHERE reporter_id = ? ORDER BY created_at DESC LIMIT 8`,
        [ctx.userId]
      );
      return { incidents: rows };
    }

    case 'search_disaster_knowledge_rag': {
      const query = String(args.query || '');
      const hint = typeof args.categoryHint === 'string' ? args.categoryHint : undefined;
      return { chunks: searchDisasterKnowledgeRag(query, hint, 3) };
    }

    case 'coordinate_specialist_swarm': {
      const result = await runCentralOrchestrator({
        triggerType: 'chat',
        userId: ctx.userId,
        message: String(args.summaryMessage || 'Coordinate emergency response'),
        preferredLanguage: ctx.preferredLanguage,
        state: ctx.userState,
        district: ctx.userDistrict,
        latitude: typeof args.latitude === 'number' ? args.latitude : ctx.requestLat,
        longitude: typeof args.longitude === 'number' ? args.longitude : ctx.requestLng,
        incidentId: typeof args.incidentId === 'string' ? args.incidentId : null,
        requestedQuantity: typeof args.requestedQuantity === 'number' ? args.requestedQuantity : undefined,
      });
      return {
        runId: result.runId,
        requiresHumanApproval: result.requiresHumanApproval,
        matchedSupplyItems: result.resources.matchedItems.length,
        recommendedResponders: result.rescue?.recommendedResponders || [],
        weatherRisk: result.weather.riskSummary,
      };
    }

    default:
      return { error: `Unknown tool: ${toolName}` };
  }
}
