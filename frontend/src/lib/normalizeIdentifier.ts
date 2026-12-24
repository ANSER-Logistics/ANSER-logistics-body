// Chuẩn hoá trước khi so sánh cả dữ liệu cũ lẫn dữ liệu mới.
// Giữ dấu, hoa thường, số 0 đầu mã và khoảng trắng bên trong.
export function normalizeIdentifier(value: string) {
  return value
    .replace(/\p{Default_Ignorable_Code_Point}/gu, "")
    .trim()
    .normalize("NFC");
}
