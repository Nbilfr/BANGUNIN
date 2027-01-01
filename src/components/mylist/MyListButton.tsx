"use client";

import clsx from "clsx";
import type { MediaCard } from "@/lib/rebahin/types";
import { CheckIcon, PlusIcon } from "@/components/ui/Icons";
import { useMyList } from "./MyListProvider";

interface MyListButtonProps {
  item: MediaCard;
  variant?: "icon" | "button";
  className?: string;
}

export default function MyListButton({ item, variant = "button", className }: MyListButtonProps) {
  const { has, toggle, ready } = useMyList();
  const active = ready && has(item);

  if (variant === "icon") {
    return (
      <button
        type="button"
        aria-label={active ? `Hapus ${item.title} dari daftar saya` : `Tambah ${item.title} ke daftar saya`}
        aria-pressed={active}
        className={clsx("icon-btn", className)}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          toggle(item);
        }}
      >
        {active ? <CheckIcon /> : <PlusIcon />}
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={active}
      className={clsx("nf-btn nf-btn-info", className)}
      onClick={(event) => {
        event.preventDefault();
        toggle(item);
      }}
    >
      {active ? <CheckIcon /> : <PlusIcon />}
      {active ? "Ditambahkan" : "Daftar Saya"}
    </button>
  );
}
