import { dbClient, dbSql } from '../../db/client.js';
import { InventoryRecord } from '../../db/types.js';

export interface ResourceMatch {
  inventoryId: string;
  warehouseId: string;
  warehouseName: string;
  supplierId: string;
  itemName: string;
  itemCategory: string;
  unit: string;
  quantityAvailable: number;
  recommendedAllocation: number;
}

export interface ResourceManagementOutput {
  matchedItems: ResourceMatch[];
  shortages: string[];
  totalAvailableUnits: number;
}

export async function runResourceManagementAgent(params: {
  requiredResources: string[];
  requestedQuantity?: number;
  state: string;
}): Promise<ResourceManagementOutput> {
  const rows = await dbClient.queryAll<InventoryRecord>(
    `SELECT i.*, w.name as warehouse_name, w.supplier_id, w.state, w.district
     FROM inventory i
     JOIN warehouses w ON w.id = i.warehouse_id
     WHERE w.is_active = ${dbSql.boolLit(true)} AND i.quantity_available > 0
     ORDER BY CASE WHEN LOWER(w.state) = LOWER(?) THEN 0 ELSE 1 END, i.quantity_available DESC`,
    [params.state]
  );

  const desiredQty = Math.max(1, params.requestedQuantity || 20);
  const matchedItems: ResourceMatch[] = [];
  const shortages: string[] = [];

  for (const reqKey of params.requiredResources) {
    const keyword = reqKey.replace(/_/g, ' ').toLowerCase();
    const match = rows.find(
      (r) =>
        r.item_category.toLowerCase().includes(keyword.split(' ')[0]) ||
        r.item_name.toLowerCase().includes(keyword.split(' ')[0]) ||
        (keyword.includes('water') && r.item_category === 'water') ||
        (keyword.includes('food') && r.item_category === 'food') ||
        (keyword.includes('medical') && r.item_category === 'medicine')
    );

    if (match && match.quantity_available > 0) {
      const safeQty = Math.min(desiredQty, match.quantity_available);
      matchedItems.push({
        inventoryId: match.id,
        warehouseId: match.warehouse_id,
        warehouseName: match.warehouse_name || 'Relief Warehouse',
        supplierId: match.supplier_id || '',
        itemName: match.item_name,
        itemCategory: match.item_category,
        unit: match.unit,
        quantityAvailable: match.quantity_available,
        recommendedAllocation: safeQty,
      });
      if (safeQty < desiredQty) {
        shortages.push(`${match.item_name}: requested ${desiredQty}, only ${match.quantity_available} available`);
      }
    } else if (!['assessment', 'rescue_team'].includes(reqKey)) {
      shortages.push(`No stock available for ${reqKey}`);
    }
  }

  return {
    matchedItems,
    shortages,
    totalAvailableUnits: rows.reduce((sum, r) => sum + r.quantity_available, 0),
  };
}
