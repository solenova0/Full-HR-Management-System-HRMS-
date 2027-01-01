import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveBlob } from "./download";

describe("saveBlob", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => "blob:hrms-test"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("creates a transient link, clicks it and revokes the object URL", () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const blob = new Blob(["%PDF-1.4"], { type: "application/pdf" });

    saveBlob(blob, "payslip-PS-1.pdf");

    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(click).toHaveBeenCalledTimes(1);
    const anchors = document.querySelectorAll("a");
    expect(anchors).toHaveLength(0);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:hrms-test");
  });

  it("sets the download file name and hides the anchor during click", () => {
    let capturedDownload = "";
    let capturedDisplay = "";
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      capturedDownload = this.download;
      capturedDisplay = this.style.display;
    });

    saveBlob(new Blob(["data"]), "report.csv");

    expect(click).toHaveBeenCalledTimes(1);
    expect(capturedDownload).toBe("report.csv");
    expect(capturedDisplay).toBe("none");
  });
});
