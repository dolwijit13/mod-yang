import { and, asc, count, eq, isNull, max, sql } from "drizzle-orm";
import type { Category } from "@/lib/types";
import { getDb, type Db } from "../db/client";
import { categories, items } from "../db/schema";
import { isPgUniqueViolation, NotFoundError, ValidationError } from "../errors";
import { serializeCategory } from "../serializers";

function validateCategoryName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) {
    throw new ValidationError("กรุณาระบุชื่อหมวดหมู่");
  }
  if (name.length > 60) {
    throw new ValidationError("ชื่อหมวดหมู่ต้องไม่เกิน 60 ตัวอักษร");
  }
  return name;
}

function parseSortOrder(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 0) {
    throw new ValidationError("ลำดับต้องเป็นจำนวนเต็มที่ไม่ติดลบ");
  }
  return num;
}

export async function listCategories(
  userId: number,
  options: { db?: Db } = {}
): Promise<Category[]> {
  const db = options.db ?? getDb();

  const [categoryRows, countRows] = await Promise.all([
    db
      .select()
      .from(categories)
      .where(eq(categories.user_id, userId))
      .orderBy(asc(categories.sort_order), asc(categories.id)),
    db
      .select({
        category_id: items.category_id,
        total: count(),
      })
      .from(items)
      .where(and(eq(items.user_id, userId), isNull(items.archived_at)))
      .groupBy(items.category_id),
  ]);

  const countMap = new Map<number, number>();
  for (const row of countRows) {
    if (row.category_id !== null) {
      countMap.set(row.category_id, Number(row.total));
    }
  }

  return categoryRows.map((cat) => serializeCategory(cat, countMap.get(cat.id) ?? 0));
}

export async function createCategory(
  userId: number,
  input: { name?: unknown; sort_order?: unknown },
  options: { db?: Db; now?: Date } = {}
): Promise<Category> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();
  const name = validateCategoryName(input.name);

  let sortOrder: number;
  if (
    input.sort_order !== undefined &&
    input.sort_order !== null &&
    String(input.sort_order).trim() !== ""
  ) {
    sortOrder = parseSortOrder(input.sort_order);
  } else {
    const [maxRow] = await db
      .select({ maxSort: max(categories.sort_order) })
      .from(categories)
      .where(eq(categories.user_id, userId));
    sortOrder = (maxRow?.maxSort ?? 0) + 1;
  }

  try {
    const [created] = await db
      .insert(categories)
      .values({
        user_id: userId,
        name,
        sort_order: sortOrder,
        created_at: now,
        updated_at: now,
      })
      .returning();

    if (!created) throw new Error("Failed to create category");
    return serializeCategory(created, 0);
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new ValidationError("มีชื่อหมวดหมู่นี้อยู่แล้ว");
    }
    throw err;
  }
}

export async function updateCategory(
  userId: number,
  categoryId: number,
  input: { name?: unknown; sort_order?: unknown },
  options: { db?: Db; now?: Date } = {}
): Promise<Category> {
  const db = options.db ?? getDb();
  const now = options.now ?? new Date();

  const [existing] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.user_id, userId)))
    .limit(1);

  if (!existing) {
    throw new NotFoundError();
  }

  const updates: { name?: string; sort_order?: number; updated_at: Date } = {
    updated_at: now,
  };

  if ("name" in input && input.name !== undefined) {
    updates.name = validateCategoryName(input.name);
  }
  if ("sort_order" in input && input.sort_order !== undefined) {
    updates.sort_order = parseSortOrder(input.sort_order);
  }

  try {
    const [updated] = await db
      .update(categories)
      .set(updates)
      .where(and(eq(categories.id, categoryId), eq(categories.user_id, userId)))
      .returning();

    const [countRow] = await db
      .select({ total: count() })
      .from(items)
      .where(
        and(
          eq(items.user_id, userId),
          eq(items.category_id, categoryId),
          isNull(items.archived_at)
        )
      );

    return serializeCategory(updated ?? existing, Number(countRow?.total ?? 0));
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new ValidationError("มีชื่อหมวดหมู่นี้อยู่แล้ว");
    }
    throw err;
  }
}

export async function deleteCategory(
  userId: number,
  categoryId: number,
  options: { db?: Db } = {}
): Promise<void> {
  const db = options.db ?? getDb();
  const deleted = await db
    .delete(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.user_id, userId)))
    .returning({ id: categories.id });

  if (deleted.length === 0) {
    throw new NotFoundError();
  }
}

export async function assertCategoryOwnedByUser(
  db: Db | Parameters<Parameters<Db["transaction"]>[0]>[0],
  userId: number,
  categoryId: number
): Promise<void> {
  const [found] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.id, categoryId), eq(categories.user_id, userId)))
    .limit(1);

  if (!found) {
    throw new NotFoundError();
  }
}

// Re-export sql helper usage check
export { sql };
