/**
 * JSON for embedding inside an HTML `<script>` element.
 *
 * `JSON.stringify` leaves `<`, `>`, `&`, U+2028, and U+2029 as-is. A value
 * containing `</script>` can close the surrounding script element, and the
 * two line separators are valid JSON but terminate JavaScript string
 * literals. The replacements are valid JSON escapes and round-trip through
 * `JSON.parse`.
 */
export function safeJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
