import { beforeEach, expect, it, vi } from "vitest";
vi.mock("@/server/db/client", () => import("@test/db"));
vi.mock("@/server/session", () => ({ requireAdminUser: async () => ({ user: { role: "admin" } }) }));

import { resetDb } from "@test/db";
import { PATCH } from "@/app/api/customers/[id]/route";
import { createCustomer, getCustomerById } from "@/server/store/customers";

beforeEach(resetDb);

it.each([{}, { taxCode: null }, { ignored: 1 }])("PATCH %j trả lại khách hàng hiện tại", async (body) => {
  const customer = await createCustomer({ name: "Lan", phone: "0901" });
  const res = await PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: customer.id }),
  });
  expect(res.status).toBe(200);
  expect((await res.json()).customer).toMatchObject({ id: customer.id, name: "Lan", phone: "0901", taxCode: null });
  expect(await getCustomerById(customer.id)).toEqual(customer);
});

it("PATCH có thay đổi vẫn ghi đúng", async () => {
  const customer = await createCustomer({ name: "Lan" });
  const res = await PATCH(
    new Request("http://localhost", {
      method: "PATCH",
      body: JSON.stringify({ phone: "0901", expected: { phone: null } }),
    }),
    {
      params: Promise.resolve({ id: customer.id }),
    },
  );
  expect(res.status).toBe(200);
  expect((await getCustomerById(customer.id))?.phone).toBe("0901");
});

it.each([
  { phone: "0903" },
  { phone: "0903", expected: null },
  { phone: "0903", expected: [] },
  { phone: "0903", expected: {} },
  { phone: "0903", expected: { phone: 901 } },
  { name: "Mai", phone: "0903", expected: { name: "Lan" } },
  { name: "Mai", expected: { name: null } },
  { phone: null },
  { taxCode: "0990002918" },
])("PATCH từ chối ghi khi thiếu hoặc sai dữ liệu đối chiếu %j", async (body) => {
  const customer = await createCustomer({ name: "Lan", phone: "0901" });
  const res = await PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: customer.id }),
  });
  expect(res.status).toBe(400);
  expect((await res.json()).message).toMatch(/đối chiếu|ban đầu/);
  expect(await getCustomerById(customer.id)).toEqual(customer);
});

it("PATCH không ghi cả tên khi số điện thoại đã đổi", async () => {
  const customer = await createCustomer({ name: "Lan", phone: "0902" });
  const body = { name: "Mai", phone: "0903", expected: { name: "Lan", phone: "0901" } };
  const res = await PATCH(new Request("http://localhost", { method: "PATCH", body: JSON.stringify(body) }), {
    params: Promise.resolve({ id: customer.id }),
  });
  expect(res.status).toBe(409);
  expect(await getCustomerById(customer.id)).toEqual(customer);
});
