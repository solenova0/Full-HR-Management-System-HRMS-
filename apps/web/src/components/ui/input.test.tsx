import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Checkbox, Input, Select, Textarea } from "./input";

describe("form input primitives", () => {
  it("forwards refs and defaults inputs to text", () => {
    const ref = createRef<HTMLInputElement>();
    render(<Input ref={ref} aria-label="Employee name" />);
    const input = screen.getByLabelText("Employee name");
    expect(ref.current).toBe(input);
    expect(input).toHaveAttribute("type", "text");
  });

  it("forwards textarea, select and checkbox interactions", async () => {
    const onInput = vi.fn();
    const onTextarea = vi.fn();
    const onSelect = vi.fn();
    const onCheckbox = vi.fn();
    render(
      <>
        <Input aria-label="Title" onChange={onInput} />
        <Textarea aria-label="Notes" onChange={onTextarea} />
        <Select aria-label="Status" defaultValue="ACTIVE" onChange={onSelect}>
          <option value="ACTIVE">Active</option>
          <option value="ARCHIVED">Archived</option>
        </Select>
        <Checkbox aria-label="Enabled" onChange={onCheckbox} />
      </>,
    );
    await userEvent.type(screen.getByLabelText("Title"), "A");
    await userEvent.type(screen.getByLabelText("Notes"), "B");
    await userEvent.selectOptions(screen.getByLabelText("Status"), "ARCHIVED");
    await userEvent.click(screen.getByLabelText("Enabled"));
    expect(onInput).toHaveBeenCalled();
    expect(onTextarea).toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ target: expect.objectContaining({ value: "ARCHIVED" }) }));
    expect(onCheckbox).toHaveBeenCalledWith(expect.objectContaining({ target: expect.objectContaining({ checked: true }) }));
  });

  it("merges custom classes", () => {
    render(
      <>
        <Input aria-label="Custom" className="w-20" />
        <Textarea aria-label="Custom notes" className="min-h-40" />
      </>,
    );
    expect(screen.getByLabelText("Custom").className).toContain("w-20");
    expect(screen.getByLabelText("Custom notes").className).toContain("min-h-40");
  });
});
