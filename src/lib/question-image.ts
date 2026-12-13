const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1920;
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

// PNG のシグネチャと IHDR から実際の寸法を確認する。
export function decodeQuestionImage(dataUrl: string): Uint8Array {
  const prefix = "data:image/png;base64,";
  if (!dataUrl.startsWith(prefix) || dataUrl.length > 2_800_000) {
    throw new Error("Invalid image");
  }
  let binary: string;
  try {
    binary = atob(dataUrl.slice(prefix.length));
  } catch {
    throw new Error("Invalid image");
  }
  if (binary.length < 33 || binary.length > MAX_IMAGE_BYTES) {
    throw new Error("Invalid image");
  }
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  if (!PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    throw new Error("Invalid image");
  }
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (header.getUint32(8) !== 13 || header.getUint32(12) !== 0x49_48_44_52) {
    throw new Error("Invalid image");
  }
  const width = header.getUint32(16);
  const height = header.getUint32(20);
  if (!width || !height || width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    throw new Error("Invalid image");
  }
  // IDAT と IEND を走査し、途中で切れたファイルや余分な末尾を拒否する。
  let offset = 8;
  let hasImageData = false;
  while (offset + 12 <= bytes.length) {
    const size = header.getUint32(offset);
    const type = header.getUint32(offset + 4);
    const next = offset + 12 + size;
    if (next > bytes.length) {
      throw new Error("Invalid image");
    }
    if (type === 0x49_44_41_54) {
      hasImageData = true;
    }
    if (type === 0x49_45_4e_44) {
      if (size !== 0 || !hasImageData || next !== bytes.length) {
        throw new Error("Invalid image");
      }
      return bytes;
    }
    offset = next;
  }
  throw new Error("Invalid image");
}
