import { and, desc, eq, inArray, isNull, max, sql } from "drizzle-orm";
import type { Item, StockTransaction } from "@/lib/types";
import { getDb, type Db, type DbExecutor } from "../db/client";
import {
  categories,
  itemBrands,
  items,
  itemVariants,
  stockTransactions,
  type ItemBrandRow,
  type ItemRow,
  type ItemVariantRow,
  type StockTransactionRow,
  type UserRow,
} from "../db/schema";
import { isPgUniqueViolation, NotFoundError, ValidationError } from "../errors";
import { parseBooleanParam } from "../http";
import { parseStrictDecimal, roundTo, toNumber, toNumericString } from "../numbers";
import { serializeItem, serializeStockTransaction } from "../serializers";
import { syncLowStockTask } from "./alerts-sync";
import { sendZeroStockAlert, type WebPushDeliverFn } from "./web-push";

const ALLOWED_STOCK_IN_PRICE_STATUSES = new Set(["known", "unknown", "free"]);
const ALLOWED_TX_TYPES = new Set(["in", "out", "adjust"]);

function parseOptionalIntId(raw: unknown): number | null {
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const num = Number(String(raw).trim());
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

function parseOccurredAt(raw: unknown, now: Date): Date {
  if (raw === null || raw === undefined || String(raw).trim() === "") {
    return now;
  }
  const parsed = new Date(String(raw).trim());
  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError("รูปแบบวันที่ไม่ถูกต้อง");
  }
  return parsed;
}

function normalizeNote(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (trimmed.length > 1000) {
    throw new ValidationError("หมายเหตุต้องไม่เกิน 1000 ตัวอักษร");
  }
  return trimmed;
}

export async function resolveBrandVariant(
  db: DbExecutor,
  options: {
    itemId: number;
    userId: number;
    brand_id?: unknown;
    brand_name?: unknown;
    variant_id?: unknown;
    variant_name?: unknown;
    now?: Date;
  }
): Promise<{ brand: ItemBrandRow | null; variant: ItemVariantRow | null }> {
  const now = options.now ?? new Date();
  const brandId = parseOptionalIntId(options.brand_id);
  const brandName =
    typeof options.brand_name === "string" && options.brand_name.trim()
      ? options.brand_name.trim()
      : null;
  const variantId = parseOptionalIntId(options.variant_id);
  const variantName =
    typeof options.variant_name === "string" && options.variant_name.trim()
      ? options.variant_name.trim()
      : null;

  let brand: ItemBrandRow | null = null;
  if (brandId !== null) {
    const [found] = await db
      .select()
      .from(itemBrands)
      .where(
        and(
          eq(itemBrands.id, brandId),
          eq(itemBrands.item_id, options.itemId),
          eq(itemBrands.user_id, options.userId)
        )
      )
      .limit(1);
    if (!found) {
      throw new ValidationError("ไม่พบยี่ห้อที่เลือกสำหรับรายการนี้");
    }
    brand = found;
  } else if (brandName) {
    if (brandName.length > 80) {
      throw new ValidationError("ชื่อยี่ห้อต้องไม่เกิน 80 ตัวอักษร");
    }
    const lower = brandName.toLowerCase();
    const [existing] = await db
      .select()
      .from(itemBrands)
      .where(
        and(
          eq(itemBrands.item_id, options.itemId),
          sql`lower((${itemBrands.name})::text) = ${lower}`
        )
      )
      .limit(1);
    if (existing) {
      brand = existing;
    } else {
      try {
        const [created] = await db
          .insert(itemBrands)
          .values({
            user_id: options.userId,
            item_id: options.itemId,
            name: brandName,
            created_at: now,
            updated_at: now,
          })
          .returning();
        brand = created ?? null;
      } catch (err) {
        if (isPgUniqueViolation(err)) {
          const [raceFound] = await db
            .select()
            .from(itemBrands)
            .where(
              and(
                eq(itemBrands.item_id, options.itemId),
                sql`lower((${itemBrands.name})::text) = ${lower}`
              )
            )
            .limit(1);
          brand = raceFound ?? null;
        } else {
          throw err;
        }
      }
    }
  }

  if ((variantId !== null || variantName !== null) && !brand) {
    throw new ValidationError("กรุณาเลือกหรือระบุยี่ห้อก่อนระบุชนิด/กลิ่น");
  }

  let variant: ItemVariantRow | null = null;
  if (brand) {
    if (variantId !== null) {
      const [found] = await db
        .select()
        .from(itemVariants)
        .where(
          and(
            eq(itemVariants.id, variantId),
            eq(itemVariants.item_brand_id, brand.id),
            eq(itemVariants.user_id, options.userId)
          )
        )
        .limit(1);
      if (!found) {
        throw new ValidationError("ไม่พบชนิด/กลิ่นที่เลือกสำหรับยี่ห้อนี้");
      }
      variant = found;
    } else if (variantName) {
      if (variantName.length > 80) {
        throw new ValidationError("ชื่อชนิด/กลิ่นต้องไม่เกิน 80 ตัวอักษร");
      }
      const lower = variantName.toLowerCase();
      const [existing] = await db
        .select()
        .from(itemVariants)
        .where(
          and(
            eq(itemVariants.item_brand_id, brand.id),
            sql`lower((${itemVariants.name})::text) = ${lower}`
          )
        )
        .limit(1);
      if (existing) {
        variant = existing;
      } else {
        try {
          const [created] = await db
            .insert(itemVariants)
            .values({
              user_id: options.userId,
              item_brand_id: brand.id,
              name: variantName,
              created_at: now,
              updated_at: now,
            })
            .returning();
          variant = created ?? null;
        } catch (err) {
          if (isPgUniqueViolation(err)) {
            const [raceFound] = await db
              .select()
              .from(itemVariants)
              .where(
                and(
                  eq(itemVariants.item_brand_id, brand.id),
                  sql`lower((${itemVariants.name})::text) = ${lower}`
                )
              )
              .limit(1);
            variant = raceFound ?? null;
          } else {
            throw err;
          }
        }
      }
    }
  }

  return { brand, variant };
}

async function fetchCategoryName(
  db: DbExecutor,
  categoryId: number | null
): Promise<string | null> {
  if (categoryId === null) return null;
  const [row] = await db
    .select({ name: categories.name })
    .from(categories)
    .where(eq(categories.id, categoryId))
    .limit(1);
  return row?.name ?? null;
}

export interface StockInInput {
  input_qty?: unknown;
  use_pack?: unknown;
  input_unit?: unknown;
  unit_multiplier?: unknown;
  price_status?: unknown;
  total_price?: unknown;
  note?: unknown;
  occurred_at?: unknown;
  brand_id?: unknown;
  brand_name?: unknown;
  variant_id?: unknown;
  variant_name?: unknown;
}

export async function recordStockInInTx(
  tx: DbExecutor,
  options: {
    itemId: number;
    userId: number;
    params: StockInInput;
    now?: Date;
  }
): Promise<{
  itemRow: ItemRow;
  txRow: StockTransactionRow;
  brand: ItemBrandRow | null;
  variant: ItemVariantRow | null;
}> {
  const now = options.now ?? new Date();
  const inputQty = parseStrictDecimal(options.params.input_qty, "จำนวน");
  if (inputQty <= 0) {
    throw new ValidationError("จำนวนต้องมากกว่า 0");
  }

  const rawPriceStatus =
    options.params.price_status !== undefined &&
    options.params.price_status !== null &&
    String(options.params.price_status).trim() !== ""
      ? String(options.params.price_status).trim()
      : "unknown";
  if (!ALLOWED_STOCK_IN_PRICE_STATUSES.has(rawPriceStatus)) {
    throw new ValidationError("สถานะราคาไม่ถูกต้อง");
  }

  const occurredAt = parseOccurredAt(options.params.occurred_at, now);
  const note = normalizeNote(options.params.note);

  const [lockedItem] = await tx
    .select()
    .from(items)
    .where(and(eq(items.id, options.itemId), eq(items.user_id, options.userId)))
    .for("update");

  if (!lockedItem) {
    throw new NotFoundError();
  }

  if (lockedItem.archived_at !== null) {
    throw new ValidationError("ไม่สามารถเติมสต็อกของที่เก็บถาวรได้");
  }

  // Resolve unit and multiplier
  let inputUnit = lockedItem.base_unit;
  let multiplier = 1;
  const usePack = parseBooleanParam(options.params.use_pack);
  if (usePack) {
    if (!lockedItem.default_pack_unit || lockedItem.default_pack_size === null) {
      throw new ValidationError("รายการนี้ยังไม่ได้ตั้งค่าหน่วยแพ็ค/ลัง");
    }
    inputUnit = lockedItem.default_pack_unit;
    multiplier = toNumber(lockedItem.default_pack_size);
  } else if (
    options.params.unit_multiplier !== undefined &&
    options.params.unit_multiplier !== null &&
    String(options.params.unit_multiplier).trim() !== ""
  ) {
    multiplier = parseStrictDecimal(options.params.unit_multiplier, "ตัวคูณหน่วย");
    if (multiplier <= 0) {
      throw new ValidationError("ตัวคูณหน่วยต้องมากกว่า 0");
    }
    const customUnit =
      typeof options.params.input_unit === "string" && options.params.input_unit.trim()
        ? options.params.input_unit.trim()
        : lockedItem.base_unit;
    if (customUnit.length > 30) {
      throw new ValidationError("ชื่อหน่วยต้องไม่เกิน 30 ตัวอักษร");
    }
    inputUnit = customUnit;
  }

  const baseQtyDelta = roundTo(inputQty * multiplier, 2);
  if (baseQtyDelta <= 0) {
    throw new ValidationError("จำนวนที่แปลงแล้วต้องมากกว่า 0");
  }

  // Resolve prices
  let totalPriceStr: string | null = null;
  let unitPriceStr: string | null = null;
  if (rawPriceStatus === "free") {
    totalPriceStr = "0.00";
    unitPriceStr = "0.0000";
  } else if (rawPriceStatus === "known") {
    if (
      options.params.total_price === null ||
      options.params.total_price === undefined ||
      String(options.params.total_price).trim() === ""
    ) {
      throw new ValidationError("กรุณาระบุราคารวม หรือเลือก N/A / ฟรี");
    }
    const total = parseStrictDecimal(options.params.total_price, "ราคารวม");
    if (total < 0) {
      throw new ValidationError("ราคารวมต้องไม่ติดลบ");
    }
    totalPriceStr = toNumericString(total, 2);
    unitPriceStr = toNumericString(total / baseQtyDelta, 4);
  }

  const { brand, variant } = await resolveBrandVariant(tx, {
    itemId: lockedItem.id,
    userId: options.userId,
    brand_id: options.params.brand_id,
    brand_name: options.params.brand_name,
    variant_id: options.params.variant_id,
    variant_name: options.params.variant_name,
    now,
  });

  const newStock = roundTo(toNumber(lockedItem.current_stock) + baseQtyDelta, 2);
  const [updatedItem] = await tx
    .update(items)
    .set({
      current_stock: toNumericString(newStock, 2),
      updated_at: now,
    })
    .where(eq(items.id, lockedItem.id))
    .returning();

  const [createdTx] = await tx
    .insert(stockTransactions)
    .values({
      user_id: options.userId,
      item_id: lockedItem.id,
      item_brand_id: brand?.id ?? null,
      item_variant_id: variant?.id ?? null,
      tx_type: "in",
      input_qty: toNumericString(inputQty, 2),
      input_unit: inputUnit,
      unit_multiplier: toNumericString(multiplier, 2),
      base_qty_delta: toNumericString(baseQtyDelta, 2),
      stock_after: toNumericString(newStock, 2),
      price_status: rawPriceStatus,
      total_price: totalPriceStr,
      unit_price: unitPriceStr,
      note,
      occurred_at: occurredAt,
      created_at: now,
      updated_at: now,
    })
    .returning();

  if (!updatedItem || !createdTx) {
    throw new Error("Failed to record stock_in");
  }

  await syncLowStockTask(tx, updatedItem, now);

  return { itemRow: updatedItem, txRow: createdTx, brand, variant };
}

export async function recordStockIn(
  userId: number,
  itemId: number,
  params: StockInInput,
  options: { db?: Db; now?: Date } = {}
): Promise<{ item: Item; transaction: StockTransaction }> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  const result = await db.transaction(async (tx) => {
    const inner = await recordStockInInTx(tx, { itemId, userId, params, now });
    const categoryName = await fetchCategoryName(tx, inner.itemRow.category_id);
    return { ...inner, categoryName };
  });

  return {
    item: serializeItem(result.itemRow, result.categoryName),
    transaction: serializeStockTransaction(result.txRow, {
      itemName: result.itemRow.name,
      baseUnit: result.itemRow.base_unit,
      brandName: result.brand?.name ?? null,
      variantName: result.variant?.name ?? null,
      undoable: true,
    }),
  };
}

export async function recordStockOut(
  user: UserRow,
  itemId: number,
  params: { input_qty?: unknown; note?: unknown; occurred_at?: unknown } = {},
  options: { db?: Db; now?: Date; deliverPush?: WebPushDeliverFn } = {}
): Promise<{ item: Item; transaction: StockTransaction }> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  const rawQty =
    params.input_qty !== undefined && params.input_qty !== null ? params.input_qty : 1;
  const inputQty = parseStrictDecimal(rawQty, "จำนวน");
  if (inputQty <= 0) {
    throw new ValidationError("จำนวนต้องมากกว่า 0");
  }

  const occurredAt = parseOccurredAt(params.occurred_at, now);
  const note = normalizeNote(params.note);

  let hitZero = false;
  const result = await db.transaction(async (tx) => {
    const [lockedItem] = await tx
      .select()
      .from(items)
      .where(and(eq(items.id, itemId), eq(items.user_id, user.id)))
      .for("update");

    if (!lockedItem) {
      throw new NotFoundError();
    }

    if (lockedItem.archived_at !== null) {
      throw new ValidationError("ไม่สามารถตัดสต็อกของที่เก็บถาวรได้");
    }

    const previousStock = toNumber(lockedItem.current_stock);
    if (previousStock <= 0) {
      throw new ValidationError("สต็อกหมดแล้ว", "out_of_stock");
    }

    const consumed = roundTo(Math.min(inputQty, previousStock), 2);
    const newStock = roundTo(previousStock - consumed, 2);
    hitZero = previousStock > 0 && newStock === 0;

    const [updatedItem] = await tx
      .update(items)
      .set({
        current_stock: toNumericString(newStock, 2),
        updated_at: now,
      })
      .where(eq(items.id, lockedItem.id))
      .returning();

    const [createdTx] = await tx
      .insert(stockTransactions)
      .values({
        user_id: user.id,
        item_id: lockedItem.id,
        tx_type: "out",
        input_qty: toNumericString(consumed, 2),
        input_unit: lockedItem.base_unit,
        unit_multiplier: "1.00",
        base_qty_delta: toNumericString(-consumed, 2),
        stock_after: toNumericString(newStock, 2),
        price_status: "not_applicable",
        total_price: null,
        unit_price: null,
        note,
        occurred_at: occurredAt,
        created_at: now,
        updated_at: now,
      })
      .returning();

    if (!updatedItem || !createdTx) {
      throw new Error("Failed to record stock_out");
    }

    await syncLowStockTask(tx, updatedItem, now);
    const categoryName = await fetchCategoryName(tx, updatedItem.category_id);

    return { itemRow: updatedItem, txRow: createdTx, categoryName };
  });

  if (hitZero) {
    await sendZeroStockAlert(user, result.itemRow, {
      db,
      deliver: options.deliverPush,
      now,
    });
  }

  return {
    item: serializeItem(result.itemRow, result.categoryName),
    transaction: serializeStockTransaction(result.txRow, {
      itemName: result.itemRow.name,
      baseUnit: result.itemRow.base_unit,
      brandName: null,
      variantName: null,
      undoable: true,
    }),
  };
}

export async function recordAdjust(
  userId: number,
  itemId: number,
  params: { new_stock?: unknown; note?: unknown; occurred_at?: unknown },
  options: { db?: Db; now?: Date } = {}
): Promise<{ item: Item; transaction: StockTransaction }> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  const newStock = parseStrictDecimal(params.new_stock, "ยอดสต็อกใหม่");
  if (newStock < 0) {
    throw new ValidationError("ยอดสต็อกต้องไม่ติดลบ");
  }

  const occurredAt = parseOccurredAt(params.occurred_at, now);
  const note = normalizeNote(params.note) ?? "ปรับยอดสต็อก";

  const result = await db.transaction(async (tx) => {
    const [lockedItem] = await tx
      .select()
      .from(items)
      .where(and(eq(items.id, itemId), eq(items.user_id, userId)))
      .for("update");

    if (!lockedItem) {
      throw new NotFoundError();
    }

    if (lockedItem.archived_at !== null) {
      throw new ValidationError("ไม่สามารถปรับสต็อกของที่เก็บถาวรได้");
    }

    const delta = roundTo(newStock - toNumber(lockedItem.current_stock), 2);
    if (delta === 0) {
      throw new ValidationError("ยอดสต็อกใหม่เท่ากับยอดปัจจุบันแล้ว");
    }

    const roundedStock = roundTo(newStock, 2);
    const [updatedItem] = await tx
      .update(items)
      .set({
        current_stock: toNumericString(roundedStock, 2),
        updated_at: now,
      })
      .where(eq(items.id, lockedItem.id))
      .returning();

    const [createdTx] = await tx
      .insert(stockTransactions)
      .values({
        user_id: userId,
        item_id: lockedItem.id,
        tx_type: "adjust",
        input_qty: toNumericString(Math.abs(delta), 2),
        input_unit: lockedItem.base_unit,
        unit_multiplier: "1.00",
        base_qty_delta: toNumericString(delta, 2),
        stock_after: toNumericString(roundedStock, 2),
        price_status: "not_applicable",
        total_price: null,
        unit_price: null,
        note,
        occurred_at: occurredAt,
        created_at: now,
        updated_at: now,
      })
      .returning();

    if (!updatedItem || !createdTx) {
      throw new Error("Failed to record adjust");
    }

    await syncLowStockTask(tx, updatedItem, now);
    const categoryName = await fetchCategoryName(tx, updatedItem.category_id);

    return { itemRow: updatedItem, txRow: createdTx, categoryName };
  });

  return {
    item: serializeItem(result.itemRow, result.categoryName),
    transaction: serializeStockTransaction(result.txRow, {
      itemName: result.itemRow.name,
      baseUnit: result.itemRow.base_unit,
      brandName: null,
      variantName: null,
      undoable: true,
    }),
  };
}

export async function undoTransaction(
  userId: number,
  transactionId: number,
  options: { db?: Db; now?: Date } = {}
): Promise<{ item: Item; transaction: StockTransaction }> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  const [existingTx] = await db
    .select()
    .from(stockTransactions)
    .where(and(eq(stockTransactions.id, transactionId), eq(stockTransactions.user_id, userId)))
    .limit(1);

  if (!existingTx) {
    throw new NotFoundError();
  }

  const result = await db.transaction(async (tx) => {
    const [lockedItem] = await tx
      .select()
      .from(items)
      .where(and(eq(items.id, existingTx.item_id), eq(items.user_id, userId)))
      .for("update");

    if (!lockedItem) {
      throw new NotFoundError();
    }

    const [freshTx] = await tx
      .select()
      .from(stockTransactions)
      .where(eq(stockTransactions.id, existingTx.id))
      .limit(1);

    if (!freshTx) {
      throw new NotFoundError();
    }

    if (freshTx.undone_at !== null) {
      throw new ValidationError("รายการนี้ถูกย้อนไปแล้ว", "already_undone");
    }

    const [latestActive] = await tx
      .select({ id: stockTransactions.id })
      .from(stockTransactions)
      .where(and(eq(stockTransactions.item_id, lockedItem.id), isNull(stockTransactions.undone_at)))
      .orderBy(desc(stockTransactions.id))
      .limit(1);

    if (!latestActive || latestActive.id !== freshTx.id) {
      throw new ValidationError(
        "ย้อนได้เฉพาะรายการล่าสุดของสินค้านี้เท่านั้น",
        "not_latest_transaction"
      );
    }

    const restoredStock = roundTo(
      toNumber(lockedItem.current_stock) - toNumber(freshTx.base_qty_delta),
      2
    );
    if (restoredStock < 0) {
      throw new ValidationError(
        "ไม่สามารถย้อนรายการได้เพราะยอดสต็อกจะติดลบ",
        "invalid_restore"
      );
    }

    const [updatedItem] = await tx
      .update(items)
      .set({
        current_stock: toNumericString(restoredStock, 2),
        updated_at: now,
      })
      .where(eq(items.id, lockedItem.id))
      .returning();

    const [updatedTx] = await tx
      .update(stockTransactions)
      .set({
        undone_at: now,
        updated_at: now,
      })
      .where(eq(stockTransactions.id, freshTx.id))
      .returning();

    if (!updatedItem || !updatedTx) {
      throw new Error("Failed to undo transaction");
    }

    await syncLowStockTask(tx, updatedItem, now);

    const [categoryName, brandRow, variantRow] = await Promise.all([
      fetchCategoryName(tx, updatedItem.category_id),
      updatedTx.item_brand_id
        ? tx
            .select({ name: itemBrands.name })
            .from(itemBrands)
            .where(eq(itemBrands.id, updatedTx.item_brand_id))
            .limit(1)
            .then((r) => r[0] ?? null)
        : Promise.resolve(null),
      updatedTx.item_variant_id
        ? tx
            .select({ name: itemVariants.name })
            .from(itemVariants)
            .where(eq(itemVariants.id, updatedTx.item_variant_id))
            .limit(1)
            .then((r) => r[0] ?? null)
        : Promise.resolve(null),
    ]);

    return {
      itemRow: updatedItem,
      txRow: updatedTx,
      categoryName,
      brandName: brandRow?.name ?? null,
      variantName: variantRow?.name ?? null,
    };
  });

  return {
    item: serializeItem(result.itemRow, result.categoryName),
    transaction: serializeStockTransaction(result.txRow, {
      itemName: result.itemRow.name,
      baseUnit: result.itemRow.base_unit,
      brandName: result.brandName,
      variantName: result.variantName,
      undoable: false,
    }),
  };
}

export async function listStockTransactions(
  userId: number,
  filters: {
    item_id?: string | null;
    tx_type?: string | null;
    include_undone?: string | null;
    limit?: string | null;
  } = {},
  options: { db?: Db } = {}
): Promise<StockTransaction[]> {
  const db = options.db ?? getDb();
  const conditions = [eq(stockTransactions.user_id, userId)];

  if (filters.item_id && filters.item_id.trim()) {
    const itemId = Number.parseInt(filters.item_id.trim(), 10);
    if (Number.isFinite(itemId)) {
      conditions.push(eq(stockTransactions.item_id, itemId));
    }
  }

  if (filters.tx_type && ALLOWED_TX_TYPES.has(filters.tx_type.trim())) {
    conditions.push(eq(stockTransactions.tx_type, filters.tx_type.trim()));
  }

  if (!parseBooleanParam(filters.include_undone)) {
    conditions.push(isNull(stockTransactions.undone_at));
  }

  const parsedLimit = filters.limit ? Number.parseInt(filters.limit, 10) : 50;
  const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 100) : 50;

  const rows = await db
    .select({
      tx: stockTransactions,
      itemName: items.name,
      baseUnit: items.base_unit,
      brandName: itemBrands.name,
      variantName: itemVariants.name,
    })
    .from(stockTransactions)
    .innerJoin(items, eq(stockTransactions.item_id, items.id))
    .leftJoin(itemBrands, eq(stockTransactions.item_brand_id, itemBrands.id))
    .leftJoin(itemVariants, eq(stockTransactions.item_variant_id, itemVariants.id))
    .where(and(...conditions))
    .orderBy(desc(stockTransactions.occurred_at), desc(stockTransactions.id))
    .limit(limit);

  const itemIds = [...new Set(rows.map((r) => r.tx.item_id))];
  const latestByItem = new Map<number, number>();
  if (itemIds.length > 0) {
    const maxRows = await db
      .select({
        itemId: stockTransactions.item_id,
        maxId: max(stockTransactions.id),
      })
      .from(stockTransactions)
      .where(
        and(
          eq(stockTransactions.user_id, userId),
          isNull(stockTransactions.undone_at),
          inArray(stockTransactions.item_id, itemIds)
        )
      )
      .groupBy(stockTransactions.item_id);

    for (const row of maxRows) {
      if (row.maxId !== null) {
        latestByItem.set(row.itemId, row.maxId);
      }
    }
  }

  return rows.map((row) =>
    serializeStockTransaction(row.tx, {
      itemName: row.itemName,
      baseUnit: row.baseUnit,
      brandName: row.brandName ?? null,
      variantName: row.variantName ?? null,
      undoable: row.tx.undone_at === null && latestByItem.get(row.tx.item_id) === row.tx.id,
    })
  );
}
