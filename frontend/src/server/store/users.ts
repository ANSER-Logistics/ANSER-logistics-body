import { DEMO_ACCOUNT } from "@/server/demo";
import bcrypt from "bcryptjs";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { users } from "@/server/db/schema";

export type User = typeof users.$inferSelect;
export const ROLES = ["staff", "admin"] as const;
export type Role = (typeof ROLES)[number];
// "admin" dành riêng cho đội dev ANSER (tài khoản chủ, seed sẵn) — khách hàng chỉ tự quản lý
// nhân sự của họ ở cấp "staff" qua trang Nhân sự (không tạo/thăng cấp lên admin được từ UI/API).
export const ASSIGNABLE_ROLES = ["staff"] as const;

export async function findUserByEmail(
  email: string,
  reader: Pick<typeof db, "select"> = db,
): Promise<User | undefined> {
  const rows = await reader.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
  return rows[0];
}

export async function findUserById(id: string): Promise<User | undefined> {
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0];
}

export async function listUsers() {
  return db.select().from(users).orderBy(asc(users.firstName));
}

export class LastAdminError extends Error {}

export async function updateUser(
  id: string,
  patch: Partial<{
    firstName: string;
    lastName: string;
    phone: string | null;
    passwordHash: string;
    role: Role;
    employeeId: string | null;
  }>,
  expectedPasswordHash?: string,
  expected: Partial<Pick<User, "firstName" | "lastName" | "phone">> = {},
): Promise<User | undefined> {
  // Drizzle ném "No values to set" với .set({}) — patch rỗng thì trả bản ghi hiện tại thay vì 500.
  if (Object.values(patch).every((v) => v === undefined)) return findUserById(id);
  const targetFilter = and(
    eq(users.id, id),
    expected.firstName === undefined ? undefined : eq(users.firstName, expected.firstName),
    expected.lastName === undefined ? undefined : eq(users.lastName, expected.lastName),
    expected.phone === undefined
      ? undefined
      : expected.phone === null
        ? isNull(users.phone)
        : eq(users.phone, expected.phone),
    expectedPasswordHash === undefined ? undefined : eq(users.passwordHash, expectedPasswordHash),
  );
  if (patch.role !== undefined) {
    return db.transaction(async (tx) => {
      // Hai thao tác giảm số admin phải xếp hàng, kể cả khi đụng hai dòng khác nhau.
      await tx.execute(sql`LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE`);
      const [target] = await tx.select().from(users).where(eq(users.id, id));
      if (!target) return undefined;
      if (target.role === "admin" && patch.role !== "admin") {
        const admins = await tx.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
        if (admins.length <= 1) throw new LastAdminError("Không thể hạ quyền admin cuối cùng.");
      }
      const [updated] = await tx.update(users).set(patch).where(targetFilter).returning();
      return updated;
    });
  }
  const [updated] = await db.update(users).set(patch).where(targetFilter).returning();
  return updated;
}

export async function deleteUser(id: string) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE`);
    const [target] = await tx.select().from(users).where(eq(users.id, id));
    if (!target) return;
    if (target.role === "admin") {
      const admins = await tx.select({ id: users.id }).from(users).where(eq(users.role, "admin"));
      if (admins.length <= 1) throw new LastAdminError("Không thể xoá admin cuối cùng.");
    }
    await tx.delete(users).where(eq(users.id, id));
  });
}

export async function countAdmins() {
  const rows = await db.select().from(users).where(eq(users.role, "admin"));
  return rows.length;
}

export async function createUser(
  input: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    passwordHash: string;
    role?: Role;
    employeeId?: string;
  },
  writer: Pick<typeof db, "insert"> = db,
): Promise<User> {
  const rows = await writer
    .insert(users)
    .values({
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email.toLowerCase(),
      phone: input.phone,
      passwordHash: input.passwordHash,
      role: input.role ?? "staff",
      employeeId: input.employeeId,
    })
    .returning();
  return rows[0];
}

export function toPublicUser(user: User) {
  const { passwordHash, ...publicUser } = user;
  return publicUser;
}

export { DEMO_ACCOUNT } from "@/server/demo";

export async function seedDemoUser(writer: Pick<typeof db, "select" | "insert" | "update"> = db) {
  const existing = await findUserByEmail(DEMO_ACCOUNT.email, writer);
  if (existing) {
    // Tài khoản demo là tài khoản duy nhất từng tồn tại trước khi có phân quyền — luôn phải là
    // admin, không thì không ai quản lý được Nhân sự sau khi nâng cấp.
    if (existing.role !== "admin") await writer.update(users).set({ role: "admin" }).where(eq(users.id, existing.id));
    return;
  }
  await createUser(
    {
      firstName: DEMO_ACCOUNT.firstName,
      lastName: DEMO_ACCOUNT.lastName,
      email: DEMO_ACCOUNT.email,
      passwordHash: bcrypt.hashSync(DEMO_ACCOUNT.password, 10),
      role: "admin",
    },
    writer,
  );
}
