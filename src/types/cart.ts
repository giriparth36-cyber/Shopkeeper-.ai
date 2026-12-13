export interface PosCartItem {
  cart_key: string;
  product_id: string;
  name: string;
  unit: string;
  qty: number;
  unit_price: number;
  gst_rate: number;
  is_loose_item?: boolean;
  display_weight?: string;
  item_discount?: number;
}
