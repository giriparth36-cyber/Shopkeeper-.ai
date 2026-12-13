-- ============================================================================
-- StockSmart AI — Stage 2 Enterprise PostgreSQL Schema, RLS & Atomic RPCs
-- Run this entire script inside the Supabase SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. NORMALIZED TABLES (17 Tables — Strict Multi-Tenant business_id Isolation)
-- ----------------------------------------------------------------------------

-- 1. businesses
CREATE TABLE IF NOT EXISTS public.businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  owner_name text NOT NULL CHECK (char_length(trim(owner_name)) >= 2),
  category text NOT NULL DEFAULT 'general'
    CHECK (category IN ('pharmacy', 'grocery', 'hardware', 'clothing', 'electronics', 'general')),
  phone text,
  email text,
  address text DEFAULT '',
  city text DEFAULT '',
  state text DEFAULT '',
  pincode text,
  gstin text,
  upi_id text,
  currency text NOT NULL DEFAULT 'INR',
  logo_url text,
  enable_batch_expiry boolean NOT NULL DEFAULT false,
  pro_mode boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  phone text,
  email text,
  avatar_url text,
  default_business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'hi')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. business_members (RBAC: owner, manager, staff)
CREATE TABLE IF NOT EXISTS public.business_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'manager', 'staff')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, user_id)
);

-- 4. products
CREATE TABLE IF NOT EXISTS public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  sku text NOT NULL,
  barcode text,
  name text NOT NULL,
  name_hi text,
  category text NOT NULL DEFAULT 'General',
  unit text NOT NULL DEFAULT 'pcs',
  purchase_price numeric(12, 2) NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  selling_price numeric(12, 2) NOT NULL DEFAULT 0 CHECK (selling_price >= 0),
  mrp numeric(12, 2) NOT NULL DEFAULT 0 CHECK (mrp >= 0),
  gst_percent numeric(5, 2) NOT NULL DEFAULT 0 CHECK (gst_percent >= 0 AND gst_percent <= 100),
  hsn_code text,
  current_stock numeric(12, 3) NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  min_stock_alert numeric(12, 3) NOT NULL DEFAULT 5 CHECK (min_stock_alert >= 0),
  track_batches boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, sku)
);

-- 5. product_batches
CREATE TABLE IF NOT EXISTS public.product_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  batch_number text NOT NULL,
  mfg_date date,
  expiry_date date NOT NULL,
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  remaining_quantity numeric(12, 3) NOT NULL CHECK (remaining_quantity >= 0 AND remaining_quantity <= quantity),
  purchase_price numeric(12, 2) NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  mrp numeric(12, 2) NOT NULL DEFAULT 0 CHECK (mrp >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, product_id, batch_number)
);

-- 6. suppliers
CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  contact_person text,
  phone text,
  gstin text,
  address text,
  city text,
  balance_payable numeric(12, 2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 7. purchases
CREATE TABLE IF NOT EXISTS public.purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  invoice_number text NOT NULL,
  invoice_date date NOT NULL DEFAULT CURRENT_DATE,
  subtotal numeric(12, 2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  gst_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (gst_amount >= 0),
  total_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  payment_status text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('paid', 'partial', 'unpaid')),
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 8. purchase_items
CREATE TABLE IF NOT EXISTS public.purchase_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  purchase_id uuid NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  batch_id uuid REFERENCES public.product_batches(id) ON DELETE SET NULL,
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  purchase_price numeric(12, 2) NOT NULL CHECK (purchase_price >= 0),
  gst_percent numeric(5, 2) NOT NULL DEFAULT 0 CHECK (gst_percent >= 0 AND gst_percent <= 100),
  line_total numeric(12, 2) NOT NULL CHECK (line_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 9. customers
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text,
  email text,
  address text,
  khata_balance numeric(12, 2) NOT NULL DEFAULT 0,
  credit_limit numeric(12, 2) CHECK (credit_limit IS NULL OR credit_limit >= 0),
  last_tx_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 10. sales (Strict Idempotency via UNIQUE (business_id, client_tx_id))
CREATE TABLE IF NOT EXISTS public.sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  client_tx_id uuid NOT NULL,
  invoice_number text NOT NULL,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  subtotal numeric(12, 2) NOT NULL CHECK (subtotal >= 0),
  discount_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  gst_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (gst_amount >= 0),
  total_amount numeric(12, 2) NOT NULL CHECK (total_amount >= 0),
  cost_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (cost_amount >= 0),
  profit_amount numeric(12, 2) NOT NULL DEFAULT 0,
  payment_mode text NOT NULL CHECK (payment_mode IN ('cash', 'upi', 'card', 'khata', 'split')),
  payment_splits jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'returned', 'partial_return')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, client_tx_id)
);

-- 11. sale_items
CREATE TABLE IF NOT EXISTS public.sale_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  batch_id uuid REFERENCES public.product_batches(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  selling_price numeric(12, 2) NOT NULL CHECK (selling_price >= 0),
  purchase_price numeric(12, 2) NOT NULL CHECK (purchase_price >= 0),
  gst_percent numeric(5, 2) NOT NULL DEFAULT 0 CHECK (gst_percent >= 0 AND gst_percent <= 100),
  gst_amount numeric(12, 2) NOT NULL DEFAULT 0 CHECK (gst_amount >= 0),
  line_total numeric(12, 2) NOT NULL CHECK (line_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 12. payments
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  party_type text NOT NULL CHECK (party_type IN ('customer', 'supplier')),
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE SET NULL,
  sale_id uuid REFERENCES public.sales(id) ON DELETE SET NULL,
  purchase_id uuid REFERENCES public.purchases(id) ON DELETE SET NULL,
  direction text NOT NULL CHECK (direction IN ('in', 'out')),
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  mode text NOT NULL CHECK (mode IN ('cash', 'upi', 'card', 'bank')),
  reference text,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 13. expenses
CREATE TABLE IF NOT EXISTS public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  category text NOT NULL,
  description text NOT NULL DEFAULT '',
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  payment_mode text NOT NULL CHECK (payment_mode IN ('cash', 'upi', 'bank', 'card')),
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 14. stock_movements (Append-only inventory ledger)
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  batch_id uuid REFERENCES public.product_batches(id) ON DELETE SET NULL,
  movement_type text NOT NULL CHECK (movement_type IN ('sale', 'purchase', 'adjustment', 'return', 'expired')),
  quantity_delta numeric(12, 3) NOT NULL CHECK (quantity_delta <> 0),
  balance_after numeric(12, 3) NOT NULL CHECK (balance_after >= 0),
  reference_type text,
  reference_id uuid,
  reason text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 15. product_returns
CREATE TABLE IF NOT EXISTS public.product_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  batch_id uuid REFERENCES public.product_batches(id) ON DELETE SET NULL,
  quantity numeric(12, 3) NOT NULL CHECK (quantity > 0),
  refund_amount numeric(12, 2) NOT NULL CHECK (refund_amount >= 0),
  reason text NOT NULL,
  restocked boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 16. notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('low_stock', 'near_expiry', 'khata_due', 'sync_alert', 'system')),
  title text NOT NULL,
  message text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 17. audit_logs (Tamper-proof append-only compliance ledger)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_role text NOT NULL DEFAULT 'staff' CHECK (actor_role IN ('owner', 'manager', 'staff', 'system')),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Helpful multi-tenant performance indexes
CREATE INDEX IF NOT EXISTS idx_members_user_business ON public.business_members (user_id, business_id);
CREATE INDEX IF NOT EXISTS idx_products_business_sku ON public.products (business_id, sku);
CREATE INDEX IF NOT EXISTS idx_batches_fefo ON public.product_batches (business_id, product_id, expiry_date ASC)
  WHERE remaining_quantity > 0;
CREATE INDEX IF NOT EXISTS idx_sales_business_created ON public.sales (business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_business_prod ON public.stock_movements (business_id, product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_business_created ON public.audit_logs (business_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. SECURITY HELPER FUNCTIONS
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_business_member(b_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.business_members bm
    WHERE bm.business_id = b_id
      AND bm.user_id = auth.uid()
      AND bm.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.get_user_role(b_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT bm.role
  FROM public.business_members bm
  WHERE bm.business_id = b_id
    AND bm.user_id = auth.uid()
    AND bm.is_active = true
  LIMIT 1;
$$;

-- Auto-create profile row on new Supabase Auth user sign-up
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, phone)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    NEW.email,
    NEW.raw_user_meta_data ->> 'phone'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY (RLS) ON ALL 17 TABLES
-- ----------------------------------------------------------------------------

ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- profiles policies
CREATE POLICY "profiles_select_self" ON public.profiles
  FOR SELECT USING (id = auth.uid());
CREATE POLICY "profiles_insert_self" ON public.profiles
  FOR INSERT WITH CHECK (id = auth.uid());
CREATE POLICY "profiles_update_self" ON public.profiles
  FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- businesses policies
CREATE POLICY "businesses_select_member" ON public.businesses
  FOR SELECT USING (public.is_business_member(id));
CREATE POLICY "businesses_insert_authenticated" ON public.businesses
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND created_by = auth.uid());
CREATE POLICY "businesses_update_owner_manager" ON public.businesses
  FOR UPDATE USING (public.get_user_role(id) IN ('owner', 'manager'))
  WITH CHECK (public.get_user_role(id) IN ('owner', 'manager'));
CREATE POLICY "businesses_delete_owner" ON public.businesses
  FOR DELETE USING (public.get_user_role(id) = 'owner');

-- business_members policies
CREATE POLICY "members_select_same_business" ON public.business_members
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "members_insert_owner" ON public.business_members
  FOR INSERT WITH CHECK (public.get_user_role(business_id) = 'owner');
CREATE POLICY "members_update_owner" ON public.business_members
  FOR UPDATE USING (public.get_user_role(business_id) = 'owner')
  WITH CHECK (public.get_user_role(business_id) = 'owner');
CREATE POLICY "members_delete_owner" ON public.business_members
  FOR DELETE USING (public.get_user_role(business_id) = 'owner');

-- products policies
CREATE POLICY "products_select_member" ON public.products
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "products_insert_manager" ON public.products
  FOR INSERT WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "products_update_manager" ON public.products
  FOR UPDATE USING (public.get_user_role(business_id) IN ('owner', 'manager'))
  WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "products_delete_owner" ON public.products
  FOR DELETE USING (public.get_user_role(business_id) = 'owner');

-- product_batches policies
CREATE POLICY "batches_select_member" ON public.product_batches
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "batches_insert_manager" ON public.product_batches
  FOR INSERT WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "batches_update_manager" ON public.product_batches
  FOR UPDATE USING (public.get_user_role(business_id) IN ('owner', 'manager'))
  WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "batches_delete_owner" ON public.product_batches
  FOR DELETE USING (public.get_user_role(business_id) = 'owner');

-- suppliers policies
CREATE POLICY "suppliers_select_member" ON public.suppliers
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "suppliers_insert_manager" ON public.suppliers
  FOR INSERT WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "suppliers_update_manager" ON public.suppliers
  FOR UPDATE USING (public.get_user_role(business_id) IN ('owner', 'manager'))
  WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "suppliers_delete_owner" ON public.suppliers
  FOR DELETE USING (public.get_user_role(business_id) = 'owner');

-- purchases policies
CREATE POLICY "purchases_select_member" ON public.purchases
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "purchases_insert_manager" ON public.purchases
  FOR INSERT WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "purchases_update_manager" ON public.purchases
  FOR UPDATE USING (public.get_user_role(business_id) IN ('owner', 'manager'))
  WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "purchases_delete_owner" ON public.purchases
  FOR DELETE USING (public.get_user_role(business_id) = 'owner');

-- purchase_items policies
CREATE POLICY "purchase_items_select_member" ON public.purchase_items
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "purchase_items_insert_manager" ON public.purchase_items
  FOR INSERT WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "purchase_items_update_manager" ON public.purchase_items
  FOR UPDATE USING (public.get_user_role(business_id) IN ('owner', 'manager'))
  WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "purchase_items_delete_owner" ON public.purchase_items
  FOR DELETE USING (public.get_user_role(business_id) = 'owner');

-- customers policies
CREATE POLICY "customers_select_member" ON public.customers
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "customers_insert_member" ON public.customers
  FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "customers_update_member" ON public.customers
  FOR UPDATE USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "customers_delete_owner" ON public.customers
  FOR DELETE USING (public.get_user_role(business_id) = 'owner');

-- TAMPER-PROOF FINANCIAL HISTORY: sales (DELETE explicitly BLOCKED)
CREATE POLICY "sales_select_member" ON public.sales
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "sales_insert_member" ON public.sales
  FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "sales_update_owner_manager" ON public.sales
  FOR UPDATE USING (public.get_user_role(business_id) IN ('owner', 'manager'))
  WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "sales_block_delete" ON public.sales
  FOR DELETE USING (false);

-- TAMPER-PROOF FINANCIAL HISTORY: sale_items (DELETE explicitly BLOCKED)
CREATE POLICY "sale_items_select_member" ON public.sale_items
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "sale_items_insert_member" ON public.sale_items
  FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "sale_items_block_delete" ON public.sale_items
  FOR DELETE USING (false);

-- payments policies
CREATE POLICY "payments_select_member" ON public.payments
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "payments_insert_member" ON public.payments
  FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "payments_update_owner_manager" ON public.payments
  FOR UPDATE USING (public.get_user_role(business_id) IN ('owner', 'manager'))
  WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "payments_delete_owner" ON public.payments
  FOR DELETE USING (public.get_user_role(business_id) = 'owner');

-- expenses policies
CREATE POLICY "expenses_select_member" ON public.expenses
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "expenses_insert_manager" ON public.expenses
  FOR INSERT WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "expenses_update_manager" ON public.expenses
  FOR UPDATE USING (public.get_user_role(business_id) IN ('owner', 'manager'))
  WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "expenses_delete_owner" ON public.expenses
  FOR DELETE USING (public.get_user_role(business_id) = 'owner');

-- TAMPER-PROOF INVENTORY LEDGER: stock_movements (UPDATE & DELETE explicitly BLOCKED)
CREATE POLICY "stock_movements_select_member" ON public.stock_movements
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "stock_movements_insert_member" ON public.stock_movements
  FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "stock_movements_block_update" ON public.stock_movements
  FOR UPDATE USING (false);
CREATE POLICY "stock_movements_block_delete" ON public.stock_movements
  FOR DELETE USING (false);

-- product_returns policies
CREATE POLICY "product_returns_select_member" ON public.product_returns
  FOR SELECT USING (public.is_business_member(business_id));
CREATE POLICY "product_returns_insert_manager" ON public.product_returns
  FOR INSERT WITH CHECK (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "product_returns_block_delete" ON public.product_returns
  FOR DELETE USING (false);

-- notifications policies
CREATE POLICY "notifications_select_member" ON public.notifications
  FOR SELECT USING (
    public.is_business_member(business_id)
    AND (user_id IS NULL OR user_id = auth.uid())
  );
CREATE POLICY "notifications_insert_member" ON public.notifications
  FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE USING (
    public.is_business_member(business_id)
    AND (user_id IS NULL OR user_id = auth.uid())
  );

-- TAMPER-PROOF COMPLIANCE LEDGER: audit_logs (UPDATE & DELETE explicitly BLOCKED)
CREATE POLICY "audit_logs_select_owner_manager" ON public.audit_logs
  FOR SELECT USING (public.get_user_role(business_id) IN ('owner', 'manager'));
CREATE POLICY "audit_logs_insert_member" ON public.audit_logs
  FOR INSERT WITH CHECK (public.is_business_member(business_id));
CREATE POLICY "audit_logs_block_update" ON public.audit_logs
  FOR UPDATE USING (false);
CREATE POLICY "audit_logs_block_delete" ON public.audit_logs
  FOR DELETE USING (false);

-- ----------------------------------------------------------------------------
-- 4. ATOMIC ONBOARDING RPC (Creates Business + Owner Membership Atomically)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_business_with_owner(
  p_name text,
  p_owner_name text,
  p_category text DEFAULT 'general',
  p_phone text DEFAULT NULL,
  p_email text DEFAULT NULL,
  p_address text DEFAULT '',
  p_city text DEFAULT '',
  p_state text DEFAULT '',
  p_pincode text DEFAULT NULL,
  p_gstin text DEFAULT NULL,
  p_upi_id text DEFAULT NULL,
  p_currency text DEFAULT 'INR',
  p_logo_url text DEFAULT NULL,
  p_enable_batch_expiry boolean DEFAULT NULL
)
RETURNS public.businesses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_batch_default boolean;
  v_biz public.businesses;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_batch_default := COALESCE(
    p_enable_batch_expiry,
    p_category IN ('pharmacy', 'grocery')
  );

  INSERT INTO public.businesses (
    name, owner_name, category, phone, email, address, city, state,
    pincode, gstin, upi_id, currency, logo_url, enable_batch_expiry, created_by
  )
  VALUES (
    trim(p_name), trim(p_owner_name), p_category, p_phone, p_email,
    COALESCE(p_address, ''), COALESCE(p_city, ''), COALESCE(p_state, ''),
    p_pincode, NULLIF(upper(trim(COALESCE(p_gstin, ''))), ''),
    NULLIF(trim(COALESCE(p_upi_id, '')), ''), COALESCE(p_currency, 'INR'),
    p_logo_url, v_batch_default, v_uid
  )
  RETURNING * INTO v_biz;

  INSERT INTO public.business_members (business_id, user_id, role, is_active)
  VALUES (v_biz.id, v_uid, 'owner', true);

  UPDATE public.profiles
  SET default_business_id = v_biz.id,
      full_name = COALESCE(NULLIF(full_name, ''), trim(p_owner_name)),
      updated_at = now()
  WHERE id = v_uid;

  INSERT INTO public.audit_logs (business_id, actor_id, actor_role, action, entity_type, entity_id, metadata)
  VALUES (
    v_biz.id, v_uid, 'owner', 'BUSINESS_CREATED', 'businesses', v_biz.id,
    jsonb_build_object('category', p_category, 'enable_batch_expiry', v_batch_default)
  );

  RETURN v_biz;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. SERVER-SIDE ATOMIC RPC: process_offline_sale
--    - Strict Idempotency on (business_id, client_tx_id)
--    - Server-Side Price & GST Integrity (Never trusts frontend totals)
--    - Row-Level Locks (SELECT ... FOR UPDATE) + FEFO Batch Deduction
--    - Atomic stock_movements + audit_logs
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.process_offline_sale(
  p_business_id uuid,
  p_client_tx_id uuid,
  p_customer_id uuid DEFAULT NULL,
  p_payment_mode text DEFAULT 'cash',
  p_payment_splits jsonb DEFAULT '[]'::jsonb,
  p_discount numeric DEFAULT 0,
  p_items jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_existing_sale public.sales;
  v_sale_id uuid;
  v_invoice_number text;
  v_item record;
  v_product record;
  v_batch record;
  v_remaining_qty numeric(12, 3);
  v_deduct_qty numeric(12, 3);
  v_new_product_stock numeric(12, 3);
  v_subtotal numeric(12, 2) := 0;
  v_total_gst numeric(12, 2) := 0;
  v_total_cost numeric(12, 2) := 0;
  v_line_base numeric(12, 2);
  v_line_gst numeric(12, 2);
  v_line_total numeric(12, 2);
  v_discount numeric(12, 2) := GREATEST(COALESCE(p_discount, 0), 0);
  v_grand_total numeric(12, 2);
  v_profit numeric(12, 2);
  v_khata_amount numeric(12, 2) := 0;
BEGIN
  -- 1. Auth & Tenant Authorization Check
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: sign in required';
  END IF;

  v_role := public.get_user_role(p_business_id);
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Forbidden: caller is not an active member of business %', p_business_id;
  END IF;

  IF p_client_tx_id IS NULL THEN
    RAISE EXCEPTION 'client_tx_id is required for idempotent sale processing';
  END IF;

  IF p_payment_mode NOT IN ('cash', 'upi', 'card', 'khata', 'split') THEN
    RAISE EXCEPTION 'Invalid payment_mode: %', p_payment_mode;
  END IF;

  -- 2. Idempotency Check (returns existing sale without duplicating stock deduction)
  SELECT * INTO v_existing_sale
  FROM public.sales
  WHERE business_id = p_business_id
    AND client_tx_id = p_client_tx_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'status', 'idempotent_replay',
      'sale_id', v_existing_sale.id,
      'invoice_number', v_existing_sale.invoice_number,
      'total_amount', v_existing_sale.total_amount,
      'profit_amount', v_existing_sale.profit_amount
    );
  END IF;

  -- 3. Validate Items Array (accepts product_id + qty only; ignores any client prices)
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Sale must contain at least one item';
  END IF;

  IF p_customer_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.customers
      WHERE id = p_customer_id AND business_id = p_business_id
    ) THEN
      RAISE EXCEPTION 'Customer does not belong to this business';
    END IF;
  END IF;

  -- Generate sequential-friendly invoice number
  v_invoice_number := 'SS-' || to_char(now(), 'YYYYMMDD') || '-' || upper(substr(replace(p_client_tx_id::text, '-', ''), 1, 6));

  -- Pre-insert sale header (totals finalized after locking & pricing every line item)
  INSERT INTO public.sales (
    business_id, client_tx_id, invoice_number, customer_id,
    subtotal, discount_amount, gst_amount, total_amount, cost_amount, profit_amount,
    payment_mode, payment_splits, status, created_by
  )
  VALUES (
    p_business_id, p_client_tx_id, v_invoice_number, p_customer_id,
    0, v_discount, 0, 0, 0, 0,
    p_payment_mode, COALESCE(p_payment_splits, '[]'::jsonb), 'completed', v_uid
  )
  RETURNING id INTO v_sale_id;

  -- 4. Lock products in deterministic product_id order (prevents deadlocks)
  FOR v_item IN
    SELECT
      (elem ->> 'product_id')::uuid AS product_id,
      SUM((elem ->> 'qty')::numeric(12, 3)) AS qty
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem ->> 'product_id')::uuid
    ORDER BY (elem ->> 'product_id')::uuid ASC
  LOOP
    IF v_item.product_id IS NULL OR v_item.qty IS NULL OR v_item.qty <= 0 THEN
      RAISE EXCEPTION 'Every sale item requires a valid product_id and qty > 0';
    END IF;

    -- Lock authoritative product row on server
    SELECT * INTO v_product
    FROM public.products
    WHERE id = v_item.product_id
      AND business_id = p_business_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % not found or inactive', v_item.product_id;
    END IF;

    IF v_product.current_stock < v_item.qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (available: %, requested: %)',
        v_product.name, v_product.current_stock, v_item.qty;
    END IF;

    v_new_product_stock := v_product.current_stock - v_item.qty;

    UPDATE public.products
    SET current_stock = v_new_product_stock,
        updated_at = now()
    WHERE id = v_product.id;

    -- Server-side price, GST, and cost calculation (NEVER trusted from client)
    v_line_base := round(v_product.selling_price * v_item.qty, 2);
    v_line_gst := round(v_line_base * (v_product.gst_percent / 100.0), 2);
    v_line_total := v_line_base + v_line_gst;

    v_subtotal := v_subtotal + v_line_base;
    v_total_gst := v_total_gst + v_line_gst;
    v_total_cost := v_total_cost + round(v_product.purchase_price * v_item.qty, 2);

    -- FEFO Batch Deduction (ordered by expiry_date ASC with row locks)
    v_remaining_qty := v_item.qty;

    FOR v_batch IN
      SELECT *
      FROM public.product_batches
      WHERE business_id = p_business_id
        AND product_id = v_product.id
        AND remaining_quantity > 0
      ORDER BY expiry_date ASC, created_at ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining_qty <= 0;

      v_deduct_qty := LEAST(v_remaining_qty, v_batch.remaining_quantity);

      UPDATE public.product_batches
      SET remaining_quantity = remaining_quantity - v_deduct_qty
      WHERE id = v_batch.id;

      INSERT INTO public.sale_items (
        business_id, sale_id, product_id, batch_id, product_name,
        quantity, selling_price, purchase_price, gst_percent, gst_amount, line_total
      )
      VALUES (
        p_business_id, v_sale_id, v_product.id, v_batch.id, v_product.name,
        v_deduct_qty, v_product.selling_price, v_batch.purchase_price,
        v_product.gst_percent,
        round((v_product.selling_price * v_deduct_qty) * (v_product.gst_percent / 100.0), 2),
        round((v_product.selling_price * v_deduct_qty) * (1 + v_product.gst_percent / 100.0), 2)
      );

      INSERT INTO public.stock_movements (
        business_id, product_id, batch_id, movement_type, quantity_delta,
        balance_after, reference_type, reference_id, reason, created_by
      )
      VALUES (
        p_business_id, v_product.id, v_batch.id, 'sale', -v_deduct_qty,
        v_new_product_stock, 'sales', v_sale_id,
        'POS Sale ' || v_invoice_number || ' (FEFO batch ' || v_batch.batch_number || ')',
        v_uid
      );

      v_remaining_qty := v_remaining_qty - v_deduct_qty;
    END LOOP;

    -- If no batches exist (or non-batch-tracked product), record product-level item & movement
    IF v_remaining_qty > 0 THEN
      INSERT INTO public.sale_items (
        business_id, sale_id, product_id, batch_id, product_name,
        quantity, selling_price, purchase_price, gst_percent, gst_amount, line_total
      )
      VALUES (
        p_business_id, v_sale_id, v_product.id, NULL, v_product.name,
        v_remaining_qty, v_product.selling_price, v_product.purchase_price,
        v_product.gst_percent,
        round((v_product.selling_price * v_remaining_qty) * (v_product.gst_percent / 100.0), 2),
        round((v_product.selling_price * v_remaining_qty) * (1 + v_product.gst_percent / 100.0), 2)
      );

      INSERT INTO public.stock_movements (
        business_id, product_id, batch_id, movement_type, quantity_delta,
        balance_after, reference_type, reference_id, reason, created_by
      )
      VALUES (
        p_business_id, v_product.id, NULL, 'sale', -v_remaining_qty,
        v_new_product_stock, 'sales', v_sale_id,
        'POS Sale ' || v_invoice_number,
        v_uid
      );
    END IF;
  END LOOP;

  -- 5. Finalize Authoritative Server Totals
  v_discount := LEAST(v_discount, v_subtotal + v_total_gst);
  v_grand_total := GREATEST(v_subtotal + v_total_gst - v_discount, 0);
  v_profit := (v_subtotal - v_discount) - v_total_cost;

  UPDATE public.sales
  SET subtotal = v_subtotal,
      discount_amount = v_discount,
      gst_amount = v_total_gst,
      total_amount = v_grand_total,
      cost_amount = v_total_cost,
      profit_amount = v_profit
  WHERE id = v_sale_id;

  -- 6. Update Customer Khata Balance when paid via Khata or Split Khata
  IF p_customer_id IS NOT NULL THEN
    IF p_payment_mode = 'khata' THEN
      v_khata_amount := v_grand_total;
    ELSIF p_payment_mode = 'split' AND jsonb_typeof(p_payment_splits) = 'array' THEN
      SELECT COALESCE(SUM((s ->> 'amount')::numeric(12, 2)), 0)
      INTO v_khata_amount
      FROM jsonb_array_elements(p_payment_splits) AS s
      WHERE lower(s ->> 'mode') = 'khata';
    END IF;

    IF v_khata_amount > 0 THEN
      UPDATE public.customers
      SET khata_balance = khata_balance + v_khata_amount,
          last_tx_at = now(),
          updated_at = now()
      WHERE id = p_customer_id AND business_id = p_business_id;
    END IF;
  END IF;

  -- 7. Write Tamper-Proof Audit Log
  INSERT INTO public.audit_logs (
    business_id, actor_id, actor_role, action, entity_type, entity_id, metadata
  )
  VALUES (
    p_business_id, v_uid, v_role, 'PROCESS_OFFLINE_SALE', 'sales', v_sale_id,
    jsonb_build_object(
      'client_tx_id', p_client_tx_id,
      'invoice_number', v_invoice_number,
      'total_amount', v_grand_total,
      'profit_amount', v_profit,
      'payment_mode', p_payment_mode
    )
  );

  RETURN jsonb_build_object(
    'status', 'created',
    'sale_id', v_sale_id,
    'invoice_number', v_invoice_number,
    'subtotal', v_subtotal,
    'gst_amount', v_total_gst,
    'discount_amount', v_discount,
    'total_amount', v_grand_total,
    'profit_amount', v_profit
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_business_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_role(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_business_with_owner(
  text, text, text, text, text, text, text, text, text, text, text, text, text, boolean
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_offline_sale(
  uuid, uuid, uuid, text, jsonb, numeric, jsonb
) TO authenticated;

-- ============================================================================
-- STAGE 5: AI PROXY DAILY RATE-LIMITING TABLE & ATOMIC QUOTA RPC
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ai_usage_daily (
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  usage_date date NOT NULL DEFAULT CURRENT_DATE,
  action text NOT NULL CHECK (action IN ('ocr_purchase_bill', 'business_insights')),
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, usage_date, action)
);

ALTER TABLE public.ai_usage_daily ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_usage_daily_select_member ON public.ai_usage_daily;
CREATE POLICY ai_usage_daily_select_member
  ON public.ai_usage_daily
  FOR SELECT
  TO authenticated
  USING (public.is_business_member(business_id));

CREATE OR REPLACE FUNCTION public.check_and_increment_ai_quota(
  p_business_id uuid,
  p_action text,
  p_daily_limit integer DEFAULT 40
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF p_action NOT IN ('ocr_purchase_bill', 'business_insights') THEN
    RAISE EXCEPTION 'Unsupported AI action: %', p_action;
  END IF;

  INSERT INTO public.ai_usage_daily (business_id, usage_date, action, request_count, updated_at)
  VALUES (p_business_id, CURRENT_DATE, p_action, 0, now())
  ON CONFLICT (business_id, usage_date, action) DO NOTHING;

  SELECT request_count
  INTO v_count
  FROM public.ai_usage_daily
  WHERE business_id = p_business_id
    AND usage_date = CURRENT_DATE
    AND action = p_action
  FOR UPDATE;

  IF v_count >= p_daily_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'used', v_count,
      'limit', p_daily_limit,
      'remaining', 0
    );
  END IF;

  v_count := v_count + 1;
  UPDATE public.ai_usage_daily
  SET request_count = v_count,
      updated_at = now()
  WHERE business_id = p_business_id
    AND usage_date = CURRENT_DATE
    AND action = p_action;

  RETURN jsonb_build_object(
    'allowed', true,
    'used', v_count,
    'limit', p_daily_limit,
    'remaining', GREATEST(0, p_daily_limit - v_count)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_increment_ai_quota(uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_and_increment_ai_quota(uuid, text, integer) TO service_role;

