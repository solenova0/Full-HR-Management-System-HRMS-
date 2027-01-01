import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DataTable, Pagination, type Column } from "./table";

interface Row {
  id: string;
  name: string;
  amount: number;
}

const columns: Column<Row>[] = [
  { key: "name", label: "Name" },
  { key: "amount", label: "Amount", render: (row) => `$${row.amount}` },
];

describe("DataTable", () => {
  it("renders a loading placeholder without table rows", () => {
    render(<DataTable columns={columns} rows={undefined} loading />);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("renders an empty state with description", () => {
    render(<DataTable columns={columns} rows={[]} emptyMessage="No employees" emptyDescription="Try another filter" />);
    expect(screen.getByText("No employees")).toBeInTheDocument();
    expect(screen.getByText("Try another filter")).toBeInTheDocument();
  });

  it("renders headers and rendered cells", () => {
    render(<DataTable columns={columns} rows={[{ id: "1", name: "Ada", amount: 42 }]} />);
    expect(screen.getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Ada" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "$42" })).toBeInTheDocument();
  });

  it("supports keyboard activation of clickable rows", async () => {
    const onRowClick = vi.fn();
    render(<DataTable columns={columns} rows={[{ id: "1", name: "Ada", amount: 42 }]} onRowClick={onRowClick} />);
    const cell = screen.getByRole("cell", { name: "Ada" });
    const row = cell.closest("tr")!;
    expect(row).toHaveAttribute("tabindex", "0");
    row.focus();
    await userEvent.keyboard("{Enter}");
    expect(onRowClick).toHaveBeenCalledWith({ id: "1", name: "Ada", amount: 42 });
    await userEvent.keyboard(" ");
    expect(onRowClick).toHaveBeenCalledTimes(2);
  });

  it("only activates a row when the row itself has focus", async () => {
    const onRowClick = vi.fn();
    render(
      <DataTable
        columns={[
          ...columns,
          {
            key: "action",
            label: "Action",
            render: () => <button type="button">Open menu</button>,
          },
        ]}
        rows={[{ id: "1", name: "Ada", amount: 42 }]}
        onRowClick={onRowClick}
      />,
    );
    screen.getByRole("button", { name: "Open menu" }).focus();
    await userEvent.keyboard("{Enter}");
    expect(onRowClick).not.toHaveBeenCalled();
  });
});

describe("Pagination", () => {
  const meta = { page: 2, pageSize: 10, total: 35, totalPages: 4 };

  it("shows page context and navigates in both directions", async () => {
    const onPageChange = vi.fn();
    render(<Pagination meta={meta} page={2} onPageChange={onPageChange} />);
    expect(screen.getByText("Page 2 of 4 · 35 total")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Previous" }));
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onPageChange).toHaveBeenNthCalledWith(1, 1);
    expect(onPageChange).toHaveBeenNthCalledWith(2, 3);
  });

  it("disables navigation at the boundaries", () => {
    const { rerender } = render(<Pagination meta={{ ...meta, page: 1 }} page={1} onPageChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    rerender(<Pagination meta={{ ...meta, page: 4 }} page={4} onPageChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("renders nothing when there are no results", () => {
    const { container } = render(
      <Pagination meta={{ ...meta, total: 0, totalPages: 0 }} page={1} onPageChange={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
