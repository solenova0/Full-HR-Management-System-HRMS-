"use client";

import * as React from "react";

export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function usePagination(pageSize = 20) {
  const [page, setPage] = React.useState(1);
  const [search, setSearch] = React.useState("");
  return {
    page,
    setPage,
    search,
    setSearch: (value: string) => {
      setSearch(value);
      setPage(1);
    },
    pageSize,
    resetPage: () => setPage(1),
  };
}

export function useQueryParam(name: string): string | null {
  const [value, setValue] = React.useState<string | null>(null);
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setValue(params.get(name));
  }, [name]);
  return value;
}

export function useSearchParamState(name: string): string {
  const [value, setValue] = React.useState("");
  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setValue(params.get(name) ?? "");
  }, [name]);
  return value;
}
