import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Badge, StatusBadge } from "./badge";

describe("Badge", () => {
  it("renders content and merges custom classes", () => {
    render(<Badge variant="success" className="tracking-wide">Paid</Badge>);
    const badge = screen.getByText("Paid");
    expect(badge.className).toContain("bg-success");
    expect(badge.className).toContain("tracking-wide");
  });

  it("maps statuses to humanized labels and semantic tones", () => {
    render(
      <>
        <StatusBadge status="PAST_DUE" />
        <StatusBadge status="ON_HOLD" />
        <StatusBadge status="UNKNOWN_STATE" />
        <StatusBadge status={null} />
      </>,
    );
    expect(screen.getByText("Past Due").className).toContain("bg-destructive");
    expect(screen.getByText("On Hold").className).toContain("bg-warning");
    expect(screen.getByText("Unknown State").className).toContain("text-foreground");
    expect(screen.getByText("—").className).toContain("text-foreground");
  });
});
