export type StockStatus = "ok" | "low" | "out";
export type TxType = "in" | "out" | "adjust";
export type PriceStatus = "known" | "unknown" | "free" | "not_applicable";
export type StockInPriceStatus = "known" | "unknown" | "free";

export interface Category {
  id: number;
  name: string;
  sort_order: number;
  items_count?: number;
}

export interface ItemBrand {
  id: number;
  item_id: number;
  name: string;
}

export interface ItemVariant {
  id: number;
  item_brand_id: number;
  name: string;
}

export interface Item {
  id: number;
  category_id: number | null;
  category_name: string | null;
  name: string;
  base_unit: string;
  default_pack_unit: string | null;
  default_pack_size: number | null;
  current_stock: number;
  min_stock: number;
  stock_status: StockStatus;
  notes: string | null;
  archived_at: string | null;
  updated_at: string;
}

export interface ItemsMeta {
  total_active: number;
  low_stock_count: number;
  out_of_stock_count: number;
}

export interface ItemsResponse {
  items: Item[];
  meta: ItemsMeta;
}

export interface StockTransaction {
  id: number;
  item_id: number;
  item_name: string;
  base_unit: string;
  item_brand_id: number | null;
  brand_name: string | null;
  item_variant_id: number | null;
  variant_name: string | null;
  tx_type: TxType;
  input_qty: number;
  input_unit: string;
  unit_multiplier: number;
  base_qty_delta: number;
  stock_after: number;
  price_status: PriceStatus;
  total_price: number | null;
  unit_price: number | null;
  note: string | null;
  occurred_at: string;
  undone_at: string | null;
  undoable: boolean;
  created_at: string;
}

export interface StockMutationResponse {
  item: Item;
  transaction: StockTransaction;
}
