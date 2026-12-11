const CLASS_CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value.trim()
  );
}

/**
 * Generates a 5-character uppercase alphabetic class ID (e.g. "IFECW").
 */
export function generateShortClassCode(length = 5): string {
  let result = "";
  for (let i = 0; i < length; i += 1) {
    const idx = Math.floor(Math.random() * CLASS_CODE_ALPHABET.length);
    result += CLASS_CODE_ALPHABET[idx];
  }
  return result;
}
