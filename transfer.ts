import type { Report } from "./model";
export async function readQR(file: File, event: string) {
  const { default: jsQR } = await import("jsqr");
  const image = await createImageBitmap(file),
    canvas = document.createElement("canvas");
  const scale = Math.min(1, 2000 / Math.max(image.width, image.height));
  canvas.width = image.width * scale;
  canvas.height = image.height * scale;
  const c = canvas.getContext("2d")!;
  c.drawImage(image, 0, 0, canvas.width, canvas.height);
  const text = jsQR(
    c.getImageData(0, 0, canvas.width, canvas.height).data,
    canvas.width,
    canvas.height,
  )?.data;
  if (!text) throw Error("Could not read QR. Try a closer photo.");
  const r = JSON.parse(text);
  if (
    r.event !== event ||
    ![
      "owner",
      "name",
      "notes",
      "end",
      "start",
      "station",
      "match",
      "num",
      "id",
    ].every((k) => typeof r[k] === "string") ||
    !/^\d+$/.test(r.num) ||
    !Number.isSafeInteger(r.rev) ||
    r.rev < 1 ||
    !Number.isSafeInteger(r.at) ||
    !Array.isArray(r.flags) ||
    !r.flags.every((v: unknown) => typeof v === "string") ||
    (r.pit &&
      (!Array.isArray(r.pit) ||
        !r.pit.every((v: unknown) => typeof v === "string"))) ||
    !["auto", "tele", "speed", "accuracy", "defense", "driver"].every(
      (k) => r[k] === null || Number.isSafeInteger(r[k]),
    )
  )
    throw Error("Invalid report or different event.");
  return r as Report;
}
export function csv(rows: Report[], event: string) {
  const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const lines = [
    keys,
    ...rows.map((r) => keys.map((k) => r[k as keyof Report])),
  ];
  const data = lines
    .map((row) =>
      row
        .map(
          (v) =>
            '"' +
            String(v ?? "")
              .replace(/^\s*[=+@-]/, "'$&")
              .replaceAll('"', '""') +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type: "text/csv" }));
  a.download = event + "-reports.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
