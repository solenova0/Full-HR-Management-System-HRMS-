import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "./card";

describe("Card", () => {
  it("renders semantic sections and forwards refs", () => {
    const ref = { current: null as HTMLDivElement | null };
    render(
      <Card ref={(node) => { ref.current = node; }}>
        <CardHeader>
          <CardTitle>Payroll summary</CardTitle>
          <CardDescription>Current period</CardDescription>
        </CardHeader>
        <CardContent>Content body</CardContent>
        <CardFooter>Footer actions</CardFooter>
      </Card>,
    );
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
    expect(screen.getByRole("heading", { name: "Payroll summary" }).tagName).toBe("H3");
    expect(screen.getByText("Current period")).toBeInTheDocument();
    expect(screen.getByText("Content body")).toBeInTheDocument();
    expect(screen.getByText("Footer actions")).toBeInTheDocument();
  });
});
