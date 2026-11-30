"use client";

import { useEffect } from "react";

export function NumberInputSelection() {
  useEffect(() => {
    const selectValue = (event: Event) => {
      const input = event.target as HTMLInputElement | null;
      if (!input?.matches('input[type="number"]')) return;
      input.select();
    };
    document.addEventListener("focusin", selectValue);
    document.addEventListener("pointerup", selectValue);
    return () => {
      document.removeEventListener("focusin", selectValue);
      document.removeEventListener("pointerup", selectValue);
    };
  }, []);
  return null;
}
