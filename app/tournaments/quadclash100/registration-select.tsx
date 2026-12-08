"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import RegistrationError from "./registration/registration-error";

export default function SelectField({
  label,
  name,
  options,
  icon,
  placeholder,
  invalid,
  onValueChange,
  getOptionLabel,
  nativeRequired = false,
  gridClassName = "sm:col-span-3",
}: {
  label: string;
  name: string;
  options: readonly string[];
  icon: string;
  placeholder?: string;
  invalid?: boolean;
  onValueChange: (value: string) => void;
  getOptionLabel?: (value: string) => string;
  nativeRequired?: boolean;
  gridClassName?: string;
}) {
  const [value, setValue] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [nativeInvalid, setNativeInvalid] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const keyboardNavigationRef = useRef(true);
  const id = useId();
  const labelId = `${id}-label`;
  const triggerId = `${id}-trigger`;
  const listboxId = `${id}-listbox`;
  const errorId = `${id}-error`;
  const selectedIndex = options.indexOf(value);
  const activeOptionId = `${listboxId}-option-${activeIndex}`;
  const hasError = Boolean(invalid || nativeInvalid);

  useEffect(() => {
    if (!isOpen) return;

    function closeOnOutsidePointer(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !keyboardNavigationRef.current) return;
    const listbox = listboxRef.current;
    const option = document.getElementById(activeOptionId);
    if (!listbox || !option) return;

    const listRect = listbox.getBoundingClientRect();
    const optionRect = option.getBoundingClientRect();
    if (optionRect.top < listRect.top) {
      listbox.scrollTop -= listRect.top - optionRect.top;
    } else if (optionRect.bottom > listRect.bottom) {
      listbox.scrollTop += optionRect.bottom - listRect.bottom;
    }
  }, [activeOptionId, isOpen]);

  function openList() {
    keyboardNavigationRef.current = true;
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
    setIsOpen(true);
  }

  function chooseOption(option: string) {
    setValue(option);
    setIsOpen(false);
    setNativeInvalid(false);
    onValueChange(option);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    keyboardNavigationRef.current = true;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (isOpen) {
          setActiveIndex((current) => (current + 1) % options.length);
        } else {
          openList();
        }
        break;
      case "ArrowUp":
        event.preventDefault();
        if (isOpen) {
          setActiveIndex(
            (current) => (current - 1 + options.length) % options.length
          );
        } else {
          openList();
        }
        break;
      case "Home":
        if (isOpen) {
          event.preventDefault();
          setActiveIndex(0);
        }
        break;
      case "End":
        if (isOpen) {
          event.preventDefault();
          setActiveIndex(options.length - 1);
        }
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (isOpen) {
          const option = options[activeIndex];
          if (option) chooseOption(option);
        } else {
          openList();
        }
        break;
      case "Escape":
        if (isOpen) {
          event.preventDefault();
          setIsOpen(false);
        }
        break;
    }
  }

  return (
    <div
      ref={rootRef}
      className={`relative block text-sm font-bold text-slate-700 ${gridClassName}`}
    >
      <label
        id={labelId}
        htmlFor={triggerId}
        className="mb-1.5 flex items-center gap-2 text-[13px] font-extrabold tracking-wide text-slate-700"
      >
        <span
          aria-hidden="true"
          className="flex size-7 items-center justify-center rounded-lg bg-fuchsia-50 text-sm"
        >
          {icon}
        </span>
        <span>
          {label}
          <span
            aria-hidden="true"
            className="ml-1 text-base font-black text-red-500"
          >
            *
          </span>
        </span>
      </label>
      {nativeRequired ? (
        <select
          name={name}
          required
          value={value}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          onChange={(event) => chooseOption(event.currentTarget.value)}
          onInvalid={(event) => {
            event.preventDefault();
            setNativeInvalid(true);
            if (event.currentTarget.form?.querySelector("input:invalid, select:invalid, textarea:invalid") === event.currentTarget) {
              triggerRef.current?.focus();
            }
          }}
        >
          <option value="" />
          {options.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
      ) : <input type="hidden" name={name} value={value} />}
      <button
        ref={triggerRef}
        id={triggerId}
        data-select-trigger={name}
        type="button"
        role="combobox"
        aria-labelledby={`${labelId} ${triggerId}-value`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={isOpen ? activeOptionId : undefined}
        aria-required="true"
        aria-invalid={hasError || undefined}
        aria-describedby={hasError ? errorId : undefined}
        onClick={() => (isOpen ? setIsOpen(false) : openList())}
        onKeyDown={handleKeyDown}
        onBlur={(event) => {
          const nextTarget = event.relatedTarget;
          if (
            !(nextTarget instanceof Node) ||
            !rootRef.current?.contains(nextTarget)
          ) {
            setIsOpen(false);
          }
        }}
        className={`group flex h-12 w-full items-center justify-between rounded-2xl border bg-white px-3 text-left font-medium shadow-sm outline-none transition duration-200 hover:border-fuchsia-300 hover:shadow-md focus-visible:ring-4 focus-visible:ring-fuchsia-100 ${
          hasError
            ? "border-red-300 focus-visible:border-red-400 focus-visible:ring-red-100"
            : isOpen
              ? "border-fuchsia-400 ring-4 ring-fuchsia-100"
              : "border-slate-200"
        }`}
      >
        <span
          id={`${triggerId}-value`}
          className={`min-w-0 truncate ${value ? "text-slate-900" : "text-slate-400"}`}
        >
          {value ? (getOptionLabel?.(value) ?? value) : placeholder || `Select ${label}`}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          className={`size-5 shrink-0 text-slate-400 transition-transform duration-200 group-hover:text-fuchsia-700 ${
            isOpen ? "rotate-180 text-fuchsia-700" : ""
          }`}
        >
          <path
            d="m5 7.5 5 5 5-5"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.8"
          />
        </svg>
      </button>
      {isOpen && (
        <div className="absolute inset-x-0 top-full z-50 mt-1.5 overflow-hidden rounded-2xl border border-slate-200/80 bg-white/95 p-2 shadow-2xl shadow-indigo-950/15 ring-1 ring-slate-950/5 backdrop-blur-xl">
          <div className="px-3 py-2 text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">
            <span>Choose {label}</span>
          </div>
          <div
            ref={listboxRef}
            id={listboxId}
            role="listbox"
            aria-labelledby={labelId}
            className="registration-select-options max-h-64 overflow-y-auto"
          >
            {options.map((option, index) => {
              const selected = value === option;
              const active = activeIndex === index;
              return (
                <div
                  key={option}
                  id={`${listboxId}-option-${index}`}
                  role="option"
                  aria-selected={selected}
                  tabIndex={-1}
                  onMouseMove={() => {
                    keyboardNavigationRef.current = false;
                    setActiveIndex(index);
                  }}
                  onClick={() => chooseOption(option)}
                  className={`my-0.5 flex cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                    selected
                      ? "bg-fuchsia-50 text-fuchsia-900"
                      : active
                        ? "bg-slate-50 text-slate-950"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-950"
                  }`}
                >
                  <span>{getOptionLabel?.(option) ?? option}</span>
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="flex size-5 items-center justify-center rounded-full bg-fuchsia-700 text-xs text-white"
                    >
                      ✓
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <RegistrationError id={errorId} message={hasError ? `Please choose ${label}.` : undefined} />
    </div>
  );
}
