import { and, asc, desc, eq, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type {
  Item,
  ItemBrand,
  ItemsResponse,
  ItemVariant,
  StockTransaction,
} from "@/lib/types";
import { getDb, type Db } from "../db/client";
import {
  alertTasks,
  categories,
  itemBrands,
  items,
  itemVariants,
  stockTransactions,
} from "../db/schema";
import { isPgUniqueViolation, NotFoundError, ValidationError } from "../errors";
import { parseBooleanParam, sanitizeSqlLike } from "../http";
import { parseStrictDecimal, toNumber, toNumericString } from "../numbers";
import {
  serializeItem,
  serializeItemBrand,
  serializeItemVariant,
  serializeStockTransaction,
} from "../serializers";
import { syncLowStockTask } from "./alerts-sync";
import { assertCategoryOwnedByUser } from "./categories";
import { recordStockInInTx, resolveBrandVariant } from "./stock";

function parseNullableCategoryId(raw: unknown): number | null {
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const num = Number(String(raw).trim());
  if (!Number.isSafeInteger(num) || num <= 0) {
    throw new NotFoundError();
  }
  return num;
}

function validateItemName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) throw new ValidationError("กรุณาระบุชื่อรายการ");
  if (name.length > 120) throw new ValidationError("ชื่อรายการต้องไม่เกิน 120 ตัวอักษร");
  return name;
}

function validateBaseUnit(raw: unknown): string {
  const unit = typeof raw === "string" ? raw.trim() : "";
  if (!unit) throw new ValidationError("กรุณาระบุหน่วยหลัก");
  if (unit.length > 30) throw new ValidationError("หน่วยหลักต้องไม่เกิน 30 ตัวอักษร");
  return unit;
}

function normalizePackUnit(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const unit = String(raw).trim();
  if (!unit) return null;
  if (unit.length > 30) throw new ValidationError("หน่วยแพ็คต้องไม่เกิน 30 ตัวอักษร");
  return unit;
}

function normalizePackSize(raw: unknown): string | null {
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const size = parseStrictDecimal(raw, "จำนวนต่อแพ็ค");
  if (size <= 0) throw new ValidationError("จำนวนต่อแพ็คต้องมากกว่า 0");
  return toNumericString(size, 2);
}

function validateMinStock(raw: unknown): string {
  if (raw === undefined || raw === null || String(raw).trim() === "") return "1.00";
  const value = parseStrictDecimal(raw, "จุดแจ้งเตือน");
  if (value < 0) throw new ValidationError("จุดแจ้งเตือนต้องไม่ติดลบ");
  return toNumericString(value, 2);
}

function normalizeNotes(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const notes = String(raw);
  if (notes.length > 2000) throw new ValidationError("หมายเหตุต้องไม่เกิน 2000 ตัวอักษร");
  return notes;
}

function assertPackPaired(unit: string | null, size: string | null): void {
  const hasUnit = unit !== null && unit.length > 0;
  const hasSize = size !== null;
  if (hasUnit !== hasSize) {
    throw new ValidationError("Pack unit and pack size must both be provided or both be empty");
  }
}

export async function listItems(
  userId: number,
  filters: {
    archived?: string | null;
    category_id?: string | null;
    low_stock?: string | null;
    q?: string | null;
  } = {},
  options: { db?: Db } = {}
): Promise<ItemsResponse> {
  const db = options.db ?? getDb();
  const archivedMode = parseBooleanParam(filters.archived);

  const conditions = [
    eq(items.user_id, userId),
    archivedMode ? isNotNull(items.archived_at) : isNull(items.archived_at),
  ];

  if (filters.category_id === "uncategorized") {
    conditions.push(isNull(items.category_id));
  } else if (filters.category_id && filters.category_id.trim()) {
    const catId = Number.parseInt(filters.category_id.trim(), 10);
    if (Number.isFinite(catId)) {
      conditions.push(eq(items.category_id, catId));
    }
  }

  if (parseBooleanParam(filters.low_stock) && !archivedMode) {
    conditions.push(lte(items.current_stock, items.min_stock));
  }

  const trimmedQ = filters.q?.trim() ?? "";
  if (trimmedQ) {
    const pattern = `%${sanitizeSqlLike(trimmedQ)}%`;
    conditions.push(
      or(
        sql`${items.name} ILIKE ${pattern} ESCAPE '\\'`,
        sql`COALESCE(${items.notes}, '') ILIKE ${pattern} ESCAPE '\\'`
      )!
    );
  }

  const [rows, metaRows] = await Promise.all([
    db
      .select({
        item: items,
        categoryName: categories.name,
      })
      .from(items)
      .leftJoin(categories, eq(items.category_id, categories.id))
      .where(and(...conditions))
      .orderBy(
        sql`CASE WHEN ${items.current_stock} <= 0 THEN 0 WHEN ${items.current_stock} <= ${items.min_stock} THEN 1 ELSE 2 END`,
        asc(items.name)
      ),
    db
      .select({
        totalActive: sql<number>`COUNT(*)::int`,
        lowStockCount: sql<number>`COUNT(*) FILTER (WHERE ${items.current_stock} <= ${items.min_stock})::int`,
        outOfStockCount: sql<number>`COUNT(*) FILTER (WHERE ${items.current_stock} <= 0)::int`,
      })
      .from(items)
      .where(and(eq(items.user_id, userId), isNull(items.archived_at))),
  ]);

  const meta = metaRows[0] ?? { totalActive: 0, lowStockCount: 0, outOfStockCount: 0 };

  return {
    items: rows.map((r) => serializeItem(r.item, r.categoryName ?? null)),
    meta: {
      total_active: Number(meta.totalActive ?? 0),
      low_stock_count: Number(meta.lowStockCount ?? 0),
      out_of_stock_count: Number(meta.outOfStockCount ?? 0),
    },
  };
}

export async function suggestItems(
  userId: number,
  q: string | null | undefined,
  options: { db?: Db } = {}
): Promise<Item[]> {
  const db = options.db ?? getDb();
  const query = (q ?? "").trim();

  if (query) {
    const safeQ = sanitizeSqlLike(query);
    const containsPattern = `%${safeQ}%`;
    const prefixPattern = `${safeQ}%`;

    const rows = await db
      .select({
        item: items,
        categoryName: categories.name,
      })
      .from(items)
      .leftJoin(categories, eq(items.category_id, categories.id))
      .where(and(eq(items.user_id, userId), sql`${items.name} ILIKE ${containsPattern} ESCAPE '\\'`))
      .orderBy(
        sql`CASE WHEN ${items.archived_at} IS NULL THEN 0 ELSE 1 END`,
        sql`CASE WHEN ${items.name} ILIKE ${prefixPattern} ESCAPE '\\' THEN 0 ELSE 1 END`,
        sql`LOWER(${items.name}) ASC`
      )
      .limit(15);

    return rows.map((r) => serializeItem(r.item, r.categoryName ?? null));
  }

  const rows = await db
    .select({
      item: items,
      categoryName: categories.name,
    })
    .from(items)
    .leftJoin(categories, eq(items.category_id, categories.id))
    .where(eq(items.user_id, userId))
    .orderBy(
      sql`CASE WHEN ${items.archived_at} IS NULL THEN 0 ELSE 1 END`,
      desc(items.updated_at),
      sql`LOWER(${items.name}) ASC`
    )
    .limit(15);

  return rows.map((r) => serializeItem(r.item, r.categoryName ?? null));
}

export async function getItemDetail(
  userId: number,
  itemId: number,
  options: { db?: Db } = {}
): Promise<{ item: Item; transactions: StockTransaction[] }> {
  const db = options.db ?? getDb();

  const [itemRow] = await db
    .select({
      item: items,
      categoryName: categories.name,
    })
    .from(items)
    .leftJoin(categories, eq(items.category_id, categories.id))
    .where(and(eq(items.id, itemId), eq(items.user_id, userId)))
    .limit(1);

  if (!itemRow) {
    throw new NotFoundError();
  }

  const [latestActiveRows, txRows] = await Promise.all([
    db
      .select({ id: stockTransactions.id })
      .from(stockTransactions)
      .where(and(eq(stockTransactions.item_id, itemId), isNull(stockTransactions.undone_at)))
      .orderBy(desc(stockTransactions.id))
      .limit(1),
    db
      .select({
        tx: stockTransactions,
        brandName: itemBrands.name,
        variantName: itemVariants.name,
      })
      .from(stockTransactions)
      .leftJoin(itemBrands, eq(stockTransactions.item_brand_id, itemBrands.id))
      .leftJoin(itemVariants, eq(stockTransactions.item_variant_id, itemVariants.id))
      .where(eq(stockTransactions.item_id, itemId))
      .orderBy(desc(stockTransactions.occurred_at), desc(stockTransactions.id))
      .limit(30),
  ]);

  const latestActiveId = latestActiveRows[0]?.id ?? null;

  return {
    item: serializeItem(itemRow.item, itemRow.categoryName ?? null),
    transactions: txRows.map((row) =>
      serializeStockTransaction(row.tx, {
        itemName: itemRow.item.name,
        baseUnit: itemRow.item.base_unit,
        brandName: row.brandName ?? null,
        variantName: row.variantName ?? null,
        undoable: latestActiveId !== null && row.tx.id === latestActiveId,
      })
    ),
  };
}

export async function createItem(
  userId: number,
  rawItem: Record<string, unknown>,
  options: { db?: Db; now?: Date } = {}
): Promise<Item> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  const name = validateItemName(rawItem.name);
  const baseUnit =
    rawItem.base_unit !== undefined &&
    rawItem.base_unit !== null &&
    String(rawItem.base_unit).trim() !== ""
      ? validateBaseUnit(rawItem.base_unit)
      : "ชิ้น";
  const categoryId = parseNullableCategoryId(rawItem.category_id);
  const defaultPackUnit = normalizePackUnit(rawItem.default_pack_unit);
  const defaultPackSize = normalizePackSize(rawItem.default_pack_size);
  assertPackPaired(defaultPackUnit, defaultPackSize);
  const minStock = validateMinStock(rawItem.min_stock);
  const notes = normalizeNotes(rawItem.notes);

  // Parse initial_stock
  let initialQty = 0;
  if (
    rawItem.initial_stock !== undefined &&
    rawItem.initial_stock !== null &&
    String(rawItem.initial_stock).trim() !== ""
  ) {
    initialQty = parseStrictDecimal(rawItem.initial_stock, "สต็อกเริ่มต้น");
    if (initialQty < 0) {
      throw new ValidationError("สต็อกเริ่มต้นต้องไม่ติดลบ");
    }
  }

  try {
    const result = await db.transaction(async (tx) => {
      if (categoryId !== null) {
        await assertCategoryOwnedByUser(tx, userId, categoryId);
      }

      const [created] = await tx
        .insert(items)
        .values({
          user_id: userId,
          category_id: categoryId,
          name,
          base_unit: baseUnit,
          default_pack_unit: defaultPackUnit,
          default_pack_size: defaultPackSize,
          current_stock: "0.00",
          min_stock: minStock,
          notes,
          created_at: now,
          updated_at: now,
        })
        .returning();

      if (!created) throw new Error("Failed to create item");

      let finalItem = created;
      if (initialQty > 0) {
        const stockIn = await recordStockInInTx(tx, {
          itemId: created.id,
          userId,
          params: {
            input_qty: initialQty,
            price_status: rawItem.price_status ?? "unknown",
            total_price: rawItem.total_price,
            note:
              typeof rawItem.note === "string" && rawItem.note.trim()
                ? rawItem.note
                : "ยอดตั้งต้น",
            brand_id: rawItem.brand_id,
            brand_name: rawItem.brand_name,
            variant_id: rawItem.variant_id,
            variant_name: rawItem.variant_name,
          },
          now,
        });
        finalItem = stockIn.itemRow;
      } else if (
        rawItem.brand_id ||
        (typeof rawItem.brand_name === "string" && rawItem.brand_name.trim()) ||
        rawItem.variant_id ||
        (typeof rawItem.variant_name === "string" && rawItem.variant_name.trim())
      ) {
        await resolveBrandVariant(tx, {
          itemId: created.id,
          userId,
          brand_id: rawItem.brand_id,
          brand_name: rawItem.brand_name,
          variant_id: rawItem.variant_id,
          variant_name: rawItem.variant_name,
          now,
        });
      }

      await syncLowStockTask(tx, finalItem, now);

      let categoryName: string | null = null;
      if (finalItem.category_id !== null) {
        const [cat] = await tx
          .select({ name: categories.name })
          .from(categories)
          .where(eq(categories.id, finalItem.category_id))
          .limit(1);
        categoryName = cat?.name ?? null;
      }

      return { item: finalItem, categoryName };
    });

    return serializeItem(result.item, result.categoryName);
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new ValidationError("มีชื่อสินค้านี้อยู่แล้ว");
    }
    throw err;
  }
}

export async function updateItem(
  userId: number,
  itemId: number,
  rawItem: Record<string, unknown>,
  options: { db?: Db; now?: Date } = {}
): Promise<Item> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  const [existing] = await db
    .select()
    .from(items)
    .where(and(eq(items.id, itemId), eq(items.user_id, userId)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError();
  }

  const nextName = "name" in rawItem ? validateItemName(rawItem.name) : existing.name;
  const nextBaseUnit =
    "base_unit" in rawItem ? validateBaseUnit(rawItem.base_unit) : existing.base_unit;
  const nextCategoryId =
    "category_id" in rawItem ? parseNullableCategoryId(rawItem.category_id) : existing.category_id;
  const nextPackUnit =
    "default_pack_unit" in rawItem
      ? normalizePackUnit(rawItem.default_pack_unit)
      : existing.default_pack_unit;
  const nextPackSize =
    "default_pack_size" in rawItem
      ? normalizePackSize(rawItem.default_pack_size)
      : existing.default_pack_size;
  assertPackPaired(nextPackUnit, nextPackSize);
  const nextMinStock =
    "min_stock" in rawItem ? validateMinStock(rawItem.min_stock) : existing.min_stock;
  const nextNotes = "notes" in rawItem ? normalizeNotes(rawItem.notes) : existing.notes;
  let nextArchivedAt = existing.archived_at;
  if ("archived" in rawItem) {
    const archived = parseBooleanParam(rawItem.archived);
    nextArchivedAt = archived ? (existing.archived_at ?? now) : null;
  }

  try {
    const result = await db.transaction(async (tx) => {
      if (nextCategoryId !== null) {
        await assertCategoryOwnedByUser(tx, userId, nextCategoryId);
      }

      const [updated] = await tx
        .update(items)
        .set({
          name: nextName,
          base_unit: nextBaseUnit,
          category_id: nextCategoryId,
          default_pack_unit: nextPackUnit,
          default_pack_size: nextPackSize,
          min_stock: nextMinStock,
          notes: nextNotes,
          archived_at: nextArchivedAt,
          updated_at: now,
        })
        .where(and(eq(items.id, itemId), eq(items.user_id, userId)))
        .returning();

      const finalItem = updated ?? existing;
      await syncLowStockTask(tx, finalItem, now);

      let categoryName: string | null = null;
      if (finalItem.category_id !== null) {
        const [cat] = await tx
          .select({ name: categories.name })
          .from(categories)
          .where(eq(categories.id, finalItem.category_id))
          .limit(1);
        categoryName = cat?.name ?? null;
      }

      return { item: finalItem, categoryName };
    });

    return serializeItem(result.item, result.categoryName);
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new ValidationError("มีชื่อสินค้านี้อยู่แล้ว");
    }
    throw err;
  }
}

export async function deleteOrArchiveItem(
  userId: number,
  itemId: number,
  permanentParam: unknown,
  options: { db?: Db; now?: Date } = {}
): Promise<{ status: "deleted" } | { item: Item }> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  const [existing] = await db
    .select()
    .from(items)
    .where(and(eq(items.id, itemId), eq(items.user_id, userId)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError();
  }

  const permanent = parseBooleanParam(permanentParam);
  if (permanent && existing.archived_at !== null) {
    await db.transaction(async (tx) => {
      await tx
        .delete(alertTasks)
        .where(
          and(
            eq(alertTasks.user_id, userId),
            eq(alertTasks.source_type, "low_stock"),
            eq(alertTasks.source_id, itemId)
          )
        );
      await tx
        .delete(stockTransactions)
        .where(and(eq(stockTransactions.item_id, itemId), eq(stockTransactions.user_id, userId)));
      await tx.delete(items).where(and(eq(items.id, itemId), eq(items.user_id, userId)));
    });
    return { status: "deleted" };
  }

  const result = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(items)
      .set({ archived_at: now, updated_at: now })
      .where(and(eq(items.id, itemId), eq(items.user_id, userId)))
      .returning();

    const finalItem = updated ?? existing;
    await syncLowStockTask(tx, finalItem, now);

    let categoryName: string | null = null;
    if (finalItem.category_id !== null) {
      const [cat] = await tx
        .select({ name: categories.name })
        .from(categories)
        .where(eq(categories.id, finalItem.category_id))
        .limit(1);
      categoryName = cat?.name ?? null;
    }

    return { item: finalItem, categoryName };
  });

  return { item: serializeItem(result.item, result.categoryName) };
}

export async function listItemBrands(
  userId: number,
  itemId: number,
  q: string | null | undefined,
  options: { db?: Db } = {}
): Promise<ItemBrand[]> {
  const db = options.db ?? getDb();

  const [item] = await db
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.id, itemId), eq(items.user_id, userId)))
    .limit(1);
  if (!item) throw new NotFoundError();

  const conditions = [eq(itemBrands.item_id, itemId), eq(itemBrands.user_id, userId)];
  const trimmedQ = (q ?? "").trim();
  if (trimmedQ) {
    const pattern = `%${sanitizeSqlLike(trimmedQ)}%`;
    conditions.push(sql`${itemBrands.name} ILIKE ${pattern} ESCAPE '\\'`);
  }

  const rows = await db
    .select()
    .from(itemBrands)
    .where(and(...conditions))
    .orderBy(sql`LOWER(${itemBrands.name}) ASC`, asc(itemBrands.id))
    .limit(20);

  return rows.map(serializeItemBrand);
}

export async function listItemVariants(
  userId: number,
  brandId: number,
  q: string | null | undefined,
  options: { db?: Db } = {}
): Promise<ItemVariant[]> {
  const db = options.db ?? getDb();

  const [brand] = await db
    .select({ id: itemBrands.id })
    .from(itemBrands)
    .where(and(eq(itemBrands.id, brandId), eq(itemBrands.user_id, userId)))
    .limit(1);
  if (!brand) throw new NotFoundError();

  const conditions = [eq(itemVariants.item_brand_id, brandId), eq(itemVariants.user_id, userId)];
  const trimmedQ = (q ?? "").trim();
  if (trimmedQ) {
    const pattern = `%${sanitizeSqlLike(trimmedQ)}%`;
    conditions.push(sql`${itemVariants.name} ILIKE ${pattern} ESCAPE '\\'`);
  }

  const rows = await db
    .select()
    .from(itemVariants)
    .where(and(...conditions))
    .orderBy(sql`LOWER(${itemVariants.name}) ASC`, asc(itemVariants.id))
    .limit(20);

  return rows.map(serializeItemVariant);
}

// Keep unused toNumber avoided
export { toNumber };
