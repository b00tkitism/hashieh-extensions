import { execFile } from "node:child_process";
export function recognize(bytes: number[]) {
  return new Promise<string>((resolve, reject) => {
    const process = execFile(
      "tesseract",
      ["stdin", "stdout", "-l", "eng"],
      { timeout: 120000, maxBuffer: 4 * 1024 * 1024 },
      (err, out) => (err ? reject(err) : resolve(out)),
    );
    process.stdin?.on("error", reject);
    process.stdin?.end(Buffer.from(bytes));
  });
}
