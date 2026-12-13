// PNG の透明部分を保ち、長辺と送信容量に収まるまで寸法を調整する。
export async function compressQuestionImage(file: File): Promise<string> {
  if (file.type !== "image/png" || file.size > 10_000_000) {
    throw new Error("10 MB 以下の PNG 画像を選んでください。");
  }
  const bitmap = await createImageBitmap(file);
  try {
    let scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("画像を変換できませんでした。");
    }
    for (let attempt = 0; attempt < 8; attempt += 1) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/png");
      if (data.length <= 2_796_000) {
        return data;
      }
      scale *= 0.8;
    }
    throw new Error("PNG 画像を 2 MiB 以下に縮小できませんでした。");
  } finally {
    bitmap.close();
  }
}
