import { describe, expect, it } from "vitest";
import { checkMaterialUpload, MAX_MATERIAL_BYTES } from "@/lib/materials/upload-policy";

describe("material upload policy", () => {
  it("accepts normal study files and keeps their type", () => {
    const samples: Array<[string, string]> = [
      ["Unit 3 notes.pdf", "application/pdf"],
      ["paper.DOCX", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
      ["slides.pptx", ""],
      ["diagram.png", "image/png"],
      ["pack.zip", "application/zip"],
    ];
    for (const [name, type] of samples) {
      expect(checkMaterialUpload({ name, type, size: 1024 }).ok).toBe(true);
    }
    expect(checkMaterialUpload({ name: "a.pdf", type: "application/pdf", size: 10 })).toEqual({
      ok: true,
      extension: "pdf",
      contentType: "application/pdf",
    });
  });

  it("refuses executable or page-like files", () => {
    for (const name of ["x.html", "x.svg", "run.exe", "a.js", "b.HTM"]) {
      expect(checkMaterialUpload({ name, type: "", size: 10 }).ok).toBe(false);
    }
    expect(checkMaterialUpload({ name: "notes.pdf", type: "text/html", size: 10 }).ok).toBe(false);
  });

  it("enforces the 50MB limit", () => {
    expect(
      checkMaterialUpload({ name: "big.pdf", type: "application/pdf", size: MAX_MATERIAL_BYTES + 1 }).ok,
    ).toBe(false);
  });

  it("sanitises the extension used in the storage path", () => {
    const odd = checkMaterialUpload({ name: "weird.p/d..f", type: "", size: 10 });
    expect(odd.ok && /^[a-z0-9]+$/.test(odd.extension)).toBe(true);
    const noExt = checkMaterialUpload({ name: "README", type: "", size: 10 });
    expect(noExt.ok && noExt.extension).toBe("bin");
  });
});
