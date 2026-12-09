-- =============================================================================
-- RAKSHA AI - Transactional & Geospatial Database Functions
-- Migration: 004_functions.sql
-- =============================================================================

-- Atomic inventory allocation function preventing over-allocation
CREATE OR REPLACE FUNCTION public.allocate_supply_order(
  p_supply_request_id UUID,
  p_inventory_id UUID,
  p_quantity INTEGER,
  p_approved_by UUID,
  p_order_code TEXT
)
RETURNS UUID AS $$
DECLARE
  v_available INTEGER;
  v_warehouse_id UUID;
  v_supplier_id UUID;
  v_order_id UUID;
BEGIN
  IF p_quantity <= 0 THEN
    RAISE EXCEPTION 'Allocation quantity must be positive';
  END IF;

  -- Lock the inventory row for atomic check-and-deduct
  SELECT i.quantity_available, i.warehouse_id, w.supplier_id
  INTO v_available, v_warehouse_id, v_supplier_id
  FROM public.inventory i
  JOIN public.warehouses w ON w.id = i.warehouse_id
  WHERE i.id = p_inventory_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inventory record not found';
  END IF;

  IF v_available < p_quantity THEN
    RAISE EXCEPTION 'Insufficient inventory: requested %, available %', p_quantity, v_available;
  END IF;

  UPDATE public.inventory
  SET quantity_available = quantity_available - p_quantity,
      quantity_reserved = quantity_reserved + p_quantity,
      updated_at = NOW()
  WHERE id = p_inventory_id;

  INSERT INTO public.supply_orders (
    order_code, supply_request_id, supplier_id, warehouse_id,
    inventory_id, quantity_allocated, approved_by, status
  ) VALUES (
    p_order_code, p_supply_request_id, v_supplier_id, v_warehouse_id,
    p_inventory_id, p_quantity, p_approved_by, 'approved'
  )
  RETURNING id INTO v_order_id;

  UPDATE public.supply_requests
  SET status = 'allocated', updated_at = NOW()
  WHERE id = p_supply_request_id;

  RETURN v_order_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Nearby hospitals geospatial RPC using PostGIS ST_Distance
CREATE OR REPLACE FUNCTION public.find_nearby_hospitals(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_radius_km DOUBLE PRECISION DEFAULT 50
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  address TEXT,
  state TEXT,
  district TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  phone_number TEXT,
  emergency_department_available BOOLEAN,
  available_beds INTEGER,
  is_verified BOOLEAN,
  is_demo BOOLEAN,
  distance_km DOUBLE PRECISION
) AS $$
  SELECT
    h.id, h.name, h.address, h.state, h.district,
    h.latitude, h.longitude, h.phone_number,
    h.emergency_department_available, h.available_beds,
    h.is_verified, h.is_demo,
    ROUND((ST_Distance(h.geom, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography) / 1000.0)::numeric, 2)::double precision AS distance_km
  FROM public.hospitals h
  WHERE ST_DWithin(h.geom, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography, p_radius_km * 1000.0)
  ORDER BY distance_km ASC
  LIMIT 25;
$$ LANGUAGE sql STABLE;
