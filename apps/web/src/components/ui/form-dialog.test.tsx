import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { FormDialog, type FieldDef } from "./form-dialog";

const fields: FieldDef[] = [
  { name: "name", label: "Name", required: true },
  { name: "active", label: "Active", type: "checkbox" },
];

const schema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  active: z.boolean(),
});

describe("FormDialog", () => {
  it("validates required fields before calling onSubmit", async () => {
    const onSubmit = vi.fn();
    render(
      <FormDialog
        open
        onOpenChange={vi.fn()}
        title="Create item"
        fields={fields}
        initialValues={{ active: true }}
        schema={schema}
        onSubmit={onSubmit}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByLabelText(/Name/)).toHaveAttribute("aria-invalid", "true");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits parsed values and closes on success", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();
    render(
      <FormDialog
        open
        onOpenChange={onOpenChange}
        title="Create item"
        fields={fields}
        initialValues={{ name: "  Laptop  ", active: true }}
        schema={schema}
        submitLabel="Create"
        onSubmit={onSubmit}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onSubmit).toHaveBeenCalledWith({ name: "Laptop", active: true });
  });

  it("keeps the dialog open when submission fails", async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error("Name already exists"));
    const onOpenChange = vi.fn();
    render(
      <FormDialog
        open
        onOpenChange={onOpenChange}
        title="Create item"
        fields={fields}
        initialValues={{ name: "Laptop", active: false }}
        schema={schema}
        onSubmit={onSubmit}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Name already exists");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});
