import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { kiemMaSoThue } from "@/lib/maSoThue";
import { khopTuKhoa } from "@/lib/timKiem";
import { db } from "@/server/db/client";
import { customers, salesInvoices } from "@/server/db/schema";

export type Customer = typeof customers.$inferSelect;

export function customerType(invoiceCount: number) {
  return invoiceCount === 0 ? ("Khách hàng mới" as const) : ("Khách hàng cũ" as const);
}

export async function listCustomers(search?: string) {
  const rows = await db
    .select({
      id: customers.id,
      code: customers.code,
      name: customers.name,
      taxCode: customers.taxCode,
      phone: customers.phone,
      email: customers.email,
      address: customers.address,
      note: customers.note,
      createdAt: customers.createdAt,
      invoiceCount: sql<number>`count(${salesInvoices.id})::integer`,
      totalSpent: sql<number>`coalesce(sum(${salesInvoices.total}), 0)`.mapWith(Number),
      lastOrderAt: sql<Date | null>`max(${salesInvoices.createdAt})`,
    })
    .from(customers)
    .leftJoin(salesInvoices, eq(salesInvoices.customerId, customers.id))
    .groupBy(customers.id)
    .orderBy(asc(customers.name));

  const tuKhoa = search ?? "";
  return rows.filter((r) => khopTuKhoa(tuKhoa, r.name, r.code, r.phone, r.taxCode, r.email));
}

export type CustomerWithStats = Awaited<ReturnType<typeof listCustomers>>[number];

export async function getCustomerById(id: string) {
  const [customer] = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
  return customer;
}

/** Khách khác đang mang cùng mã số thuế (so sau khi chuẩn hoá cả hai bên). */
export async function khachTrungMaSoThue(maChuan: string, boQuaId?: string) {
  const rows = await db
    .select({ id: customers.id, name: customers.name, taxCode: customers.taxCode })
    .from(customers)
    .where(isNotNull(customers.taxCode));
  return rows.filter((r) => r.id !== boQuaId && kiemMaSoThue(r.taxCode).chuan === maChuan);
}

export async function createCustomer(input: {
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  note?: string;
  taxCode?: string | null;
}) {
  const [customer] = await db.insert(customers).values(input).returning();
  return customer;
}

export async function updateCustomer(
  id: string,
  patch: Partial<{
    name: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    note: string | null;
    taxCode: string | null;
  }>,
  expected: Partial<Pick<Customer, "name" | "phone" | "email" | "address" | "note" | "taxCode">> = {},
) {
  if (Object.values(patch).every((v) => v === undefined)) return getCustomerById(id);
  // So sánh ngay trong UPDATE để hai phiên không cùng ghi dựa trên giá trị cũ.
  const checks = (Object.keys(expected) as (keyof typeof expected)[]).map(
    (key) => sql`${customers[key]} is not distinct from ${expected[key]}`,
  );
  const [customer] = await db
    .update(customers)
    .set(patch)
    .where(and(eq(customers.id, id), ...checks))
    .returning();
  return customer;
}

export async function deleteCustomer(id: string) {
  await db.delete(customers).where(eq(customers.id, id));
}
