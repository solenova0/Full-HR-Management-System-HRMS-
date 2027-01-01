import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button, buttonVariants } from "./button";

describe("Button", () => {
  it("defaults to a non-submitting button with variant classes", () => {
    render(<Button variant="destructive">Delete</Button>);
    const button = screen.getByRole("button", { name: "Delete" });
    expect(button).toHaveAttribute("type", "button");
    expect(button.className).toContain("bg-destructive");
  });

  it("keeps an explicit type and forwards clicks", async () => {
    const onClick = vi.fn();
    render(
      <Button type="submit" onClick={onClick}>
        Save
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveAttribute("type", "submit");
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("supports asChild composition without adding a button type", () => {
    render(
      <Button asChild variant="outline">
        <a href="/employees">Employees</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Employees" });
    expect(link).toHaveAttribute("href", "/employees");
    expect(link).not.toHaveAttribute("type");
    expect(link.className).toContain("border-input");
  });

  it("exposes size variants through buttonVariants", () => {
    expect(buttonVariants({ size: "icon" })).toContain("h-9");
    expect(buttonVariants({ size: "icon" })).toContain("w-9");
  });
});
