import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { FormFields, type FieldDef } from "./form-dialog";

const fields: FieldDef[] = [
  { name: "title", label: "Title", required: true },
  { name: "notes", label: "Notes", type: "textarea", help: "Optional context" },
  {
    name: "kind",
    label: "Kind",
    type: "select",
    options: [
      { value: "ADDITION", label: "Addition" },
      { value: "DEDUCTION", label: "Deduction" },
    ],
  },
  { name: "active", label: "Active", type: "checkbox" },
];

describe("FormFields", () => {
  it("links validation errors and marks controls invalid", () => {
    render(
      <FormFields
        fields={fields}
        values={{ title: "", notes: "Long text", kind: "", active: false }}
        errors={{ title: "Title is required", notes: "Too long", kind: "Choose a kind", active: "Consent required" }}
        onChange={vi.fn()}
      />,
    );
    const title = screen.getByLabelText(/Title/);
    expect(title).toHaveAttribute("aria-invalid", "true");
    expect(title).toHaveAttribute("aria-describedby", "field-title-error");
    expect(screen.getByText("Title is required")).toHaveAttribute("id", "field-title-error");
    expect(screen.getByText("Title is required")).toHaveAttribute("role", "alert");
    expect(screen.getByLabelText("Notes")).toHaveAttribute("aria-describedby", "field-notes-error");
    expect(screen.getByLabelText("Kind")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Active")).toHaveAttribute("aria-describedby", "field-active-error");
    expect(screen.queryByText("Optional context")).not.toBeInTheDocument();
  });

  it("links help text when there is no error", () => {
    render(
      <FormFields
        fields={fields}
        values={{ title: "Accountant", notes: "", kind: "ADDITION", active: true }}
        errors={{}}
        onChange={vi.fn()}
      />,
    );
    const notes = screen.getByLabelText("Notes");
    expect(notes).toHaveAttribute("aria-describedby", "field-notes-help");
    expect(screen.getByText("Optional context")).toHaveAttribute("id", "field-notes-help");
    expect(screen.getByLabelText(/Title/)).not.toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("emits changes for text, select, textarea and checkbox controls", async () => {
    const onChange = vi.fn();
    render(
      <FormFields
        fields={fields}
        values={{ title: "", notes: "", kind: "", active: false }}
        errors={{}}
        onChange={onChange}
      />,
    );
    await userEvent.type(screen.getByLabelText(/Title/), "A");
    await userEvent.type(screen.getByLabelText("Notes"), "B");
    await userEvent.selectOptions(screen.getByLabelText("Kind"), "DEDUCTION");
    await userEvent.click(screen.getByLabelText("Active"));
    expect(onChange).toHaveBeenCalledWith("title", "A");
    expect(onChange).toHaveBeenCalledWith("notes", "B");
    expect(onChange).toHaveBeenCalledWith("kind", "DEDUCTION");
    expect(onChange).toHaveBeenCalledWith("active", true);
  });

  it("supports a single-column layout", () => {
    const { container } = render(
      <FormFields fields={fields} values={{}} errors={{}} onChange={vi.fn()} columns={1} />,
    );
    expect(container.firstElementChild?.className).toContain("grid-cols-1");
  });
});
