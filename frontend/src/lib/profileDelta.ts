type Fields = { firstName: string; lastName: string; phone: string | null };
export function profileDelta(before: Fields, after: Fields) {
  const expected: Partial<Fields> = {};
  const patch: Partial<Fields> = {};
  if (before.firstName !== after.firstName) {
    expected.firstName = before.firstName;
    patch.firstName = after.firstName;
  }
  if (before.lastName !== after.lastName) {
    expected.lastName = before.lastName;
    patch.lastName = after.lastName;
  }
  if (before.phone !== after.phone) {
    expected.phone = before.phone;
    patch.phone = after.phone;
  }
  return { ...patch, expected };
}
