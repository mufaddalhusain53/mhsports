"use client";

import { useEffect, useId, useRef, useState } from "react";

export default function ViewerSelect<T extends string>({ label, value, options, onChange, compactLabel, variant = "viewer", alwaysBelow = false }: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  compactLabel?: string;
  variant?: "viewer" | "admin-dark" | "admin-light";
  alwaysBelow?: boolean;
}) {
  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState({ left: false, above: false, maxHeight: 240 });
  const selectedLabel = options.find((option) => option.value === value)?.label ?? value;

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  function showMenu() {
    const bounds = triggerRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const below = window.innerHeight - bounds.bottom - 82;
    const above = !alwaysBelow && below < 120 && bounds.top > below;
    setPlacement({
      left: bounds.right < 176,
      above,
      maxHeight: alwaysBelow ? 240 : Math.min(240, Math.max(60, (above ? bounds.top : below) - 8)),
    });
    setOpen(true);
  }

  function focusOption(key: string) {
    const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? []);
    if (!buttons.length) return;
    const activeIndex = buttons.findIndex((button) => button === document.activeElement);
    const selectedIndex = buttons.findIndex((button) => button.getAttribute("aria-checked") === "true");
    const index = key === "Home" ? 0 : key === "End" ? buttons.length - 1
      : activeIndex < 0 ? Math.max(selectedIndex, 0)
      : (activeIndex + (key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[index].focus();
  }

  return <div ref={containerRef} className="relative min-w-0" onBlur={(event) => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const key = event.key;
      if (!open) {
        showMenu();
        window.requestAnimationFrame(() => focusOption(key));
      } else {
        focusOption(key);
      }
    }
  }}>
    <button ref={triggerRef} type="button" aria-label={`${label}: ${selectedLabel}`} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined} onClick={() => {
      if (open) setOpen(false);
      else {
        showMenu();
        if (variant !== "viewer") window.requestAnimationFrame(() => focusOption("ArrowDown"));
      }
    }} className={variant === "viewer" ? "flex max-w-full cursor-pointer items-center gap-2 rounded-full bg-slate-950/45 px-3 py-2 text-[10px] font-black text-white outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 sm:text-xs" : `flex h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 text-left text-sm font-bold outline-none transition focus-visible:ring-2 focus-visible:ring-orange-400/50 ${variant === "admin-dark" ? "border-white/15 bg-slate-950/80 text-white hover:border-orange-400/60" : "border-slate-200 bg-white text-slate-700 hover:border-orange-300"}`}>
      {compactLabel ? <><span className="min-w-0 truncate sm:hidden [@media(min-width:1024px)_and_(max-width:1100px)]:inline">{compactLabel}</span><span className="hidden max-w-28 truncate sm:inline [@media(min-width:1024px)_and_(max-width:1100px)]:hidden">{selectedLabel}</span></> : <span className={`min-w-0 truncate ${variant === "viewer" ? "max-w-28" : ""}`}>{selectedLabel}</span>}
      <span aria-hidden="true" className={`${variant === "viewer" ? "text-yellow-300" : "text-orange-500"} transition-transform ${open ? "rotate-180" : ""}`}>⌄</span>
    </button>
    {open && <div ref={menuRef} id={menuId} role="menu" aria-label={label} style={{ maxHeight: placement.maxHeight }} className={`absolute z-30 overflow-y-auto rounded-xl border p-1.5 shadow-xl ${variant === "viewer" ? `auction-theme-panel-deep w-40 border-white/20 ${placement.left ? "left-0" : "right-0"}` : variant === "admin-dark" ? "left-0 w-full border-white/15 bg-slate-900" : "left-0 w-full border-slate-200 bg-white"} ${placement.above ? "bottom-full mb-2" : "top-full mt-2"}`}>
      {options.map((option) => <button key={option.value} type="button" role="menuitemradio" aria-checked={value === option.value} tabIndex={value === option.value ? 0 : -1} onClick={() => {
          onChange(option.value);
          setOpen(false);
          triggerRef.current?.focus();
        }} className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 text-left text-xs font-bold transition focus-visible:ring-2 ${variant === "viewer" ? `py-2 focus-visible:ring-yellow-400 ${value === option.value ? "bg-yellow-400 text-slate-950" : "text-white hover:bg-white/10"}` : variant === "admin-dark" ? `py-2.5 outline-none focus-visible:ring-orange-400 ${value === option.value ? "bg-orange-400/20 text-orange-200" : "text-slate-200 hover:bg-white/10"}` : `py-2.5 outline-none focus-visible:ring-orange-400 ${value === option.value ? "bg-orange-50 text-orange-800" : "text-slate-700 hover:bg-slate-100"}`}`}>
        <span className="min-w-0 break-words">{option.label}</span>
        {value === option.value && <span aria-hidden="true">✓</span>}
      </button>)}
    </div>}
  </div>;
}
