/**
 * Chuẩn hóa chuỗi tiếng Việt để tìm kiếm không phân biệt hoa/thường và dấu.
 * Ví dụ: "Sơn Tùng - Đừng Làm Trái Tim Anh Đau" → "son tung - dung lam trai tim anh dau"
 */
export function normalizeText(value) {
  if (!value) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}

/**
 * Kiểm tra bài hát có khớp với từ khóa tìm kiếm (theo tiêu đề, nghệ sĩ, thể loại) không.
 * Hỗ trợ tìm cả có dấu lẫn không dấu.
 */
export function matchesSongQuery(song, rawQuery) {
  const normalizedQuery = normalizeText(rawQuery);
  if (!normalizedQuery) return true;

  const haystack = normalizeText(
    [song?.title, song?.artist, ...(song?.genres ?? [])].filter(Boolean).join(' '),
  );
  return haystack.includes(normalizedQuery);
}
