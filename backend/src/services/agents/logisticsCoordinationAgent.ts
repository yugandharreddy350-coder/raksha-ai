import { dbClient } from '../../db/client.js';
import { DeliveryVehicleRecord } from '../../db/types.js';
import { ResourceMatch } from './resourceManagementAgent.js';

export interface LogisticsCoordinationOutput {
  proposedAllocations: Array<{
    inventoryId: string;
    warehouseId: string;
    supplierId: string;
    itemName: string;
    quantity: number;
    unit: string;
  }>;
  availableVehicles: Array<{
    vehicleId: string;
    registrationNumber: string;
    vehicleType: string;
    capacityKg: number;
  }>;
  requiresHumanApproval: boolean;
}

export async function runLogisticsCoordinationAgent(params: {
  matchedItems: ResourceMatch[];
  state: string;
}): Promise<LogisticsCoordinationOutput> {
  const vehicles = await dbClient.queryAll<DeliveryVehicleRecord>(
    `SELECT * FROM delivery_vehicles
     WHERE status = 'available'
     ORDER BY CASE WHEN LOWER(state) = LOWER(?) THEN 0 ELSE 1 END`,
    [params.state]
  );

  const proposedAllocations = params.matchedItems
    .filter((m) => m.recommendedAllocation > 0)
    .map((m) => ({
      inventoryId: m.inventoryId,
      warehouseId: m.warehouseId,
      supplierId: m.supplierId,
      itemName: m.itemName,
      quantity: m.recommendedAllocation,
      unit: m.unit,
    }));

  return {
    proposedAllocations,
    availableVehicles: vehicles.slice(0, 5).map((v) => ({
      vehicleId: v.id,
      registrationNumber: v.registration_number,
      vehicleType: v.vehicle_type,
      capacityKg: v.capacity_kg,
    })),
    requiresHumanApproval: proposedAllocations.length > 0,
  };
}
