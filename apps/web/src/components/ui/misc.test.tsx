import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ErrorState, FormRow, LoadingScreen, PageHeader, Spinner } from "./misc";

describe("page and state primitives", () => {
  it("renders page titles, descriptions and actions", () => {
    render(<PageHeader title="Employees" description="Manage staff" actions={<button>Add</button>} />);
    expect(screen.getByRole("heading", { name: "Employees" })).toBeInTheDocument();
    expect(screen.getByText("Manage staff")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
  });

  it("announces errors and invokes retry", async () => {
    const onRetry = vi.fn();
    render(<ErrorState message="Unable to load payroll" onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Unable to load payroll");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("exposes loading state for assistive technology", () => {
    render(<Spinner />);
    expect(screen.getByRole("status", { name: "Loading" })).toBeInTheDocument();
  });

  it("renders a full-screen loading label", () => {
    render(<LoadingScreen label="Preparing workspace" />);
    expect(screen.getByRole("status")).toHaveTextContent("Preparing workspace");
  });

  it("links form labels and errors to controls", () => {
    render(
      <FormRow label="Work email" htmlFor="work-email" help="Used for sign-in" error="Email is required">
        <input id="work-email" />
      </FormRow>,
    );
    expect(screen.getByLabelText("Work email")).toHaveAttribute("id", "work-email");
    expect(screen.getByRole("alert")).toHaveTextContent("Email is required");
    expect(screen.queryByText("Used for sign-in")).not.toBeInTheDocument();
  });

  it("shows help text when no error is present", () => {
    render(
      <FormRow label="Work email" htmlFor="work-email" help="Used for sign-in">
        <input id="work-email" />
      </FormRow>,
    );
    expect(screen.getByText("Used for sign-in")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
