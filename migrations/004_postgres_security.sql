-- Apply using the trusted server database connection. Browser clients have no direct table access.
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'customers','admin_profiles','admin_sessions','cinema_locations','cinema_settings',
    'auditoriums','auditorium_settings','seats','menu_categories','menu_items','product_variants',
    'inventory','inventory_transactions','orders','order_items','order_item_categories',
    'payments','payment_refunds','order_status_history'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',table_name);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
      EXECUTE format('REVOKE ALL ON TABLE %I FROM anon',table_name);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
      EXECUTE format('REVOKE ALL ON TABLE %I FROM authenticated',table_name);
    END IF;
  END LOOP;
END $$;
