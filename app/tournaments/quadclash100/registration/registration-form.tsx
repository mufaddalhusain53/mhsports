"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import RegistrationError from "./registration-error";
import { SUMMARY_CONTACT_STORAGE_KEY } from "./summary-contact";
import {
  createCroppedPhoto,
  getCropGeometry,
  PHOTO_CROP_SIZE,
  type CropOffset,
  type PhotoDimensions,
} from "./registration-photo";
import {
  ChangeEvent,
  FormEvent,
  KeyboardEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

const teams = [
  "Ezzi United",
  "Multiplize highlanders",
  "Mavericks",
  "Strikers",
  "Did Not Play",
];
const roles = [
  "Batsman",
  "Bowler",
  "Wicket Keeper",
  "All Rounder",
  "Batting All Rounder",
  "Bowling All Rounder",
];
const battingStyles = [
  "RH Top Order",
  "RH Middle Order",
  "RH Finisher",
  "RH Lower Order",
  "LH Top Order",
  "LH Middle Order",
  "LH Finisher",
  "LH Lower Order",
];
const bowlingStyles = [
  "Right-Arm Medium",
  "Left-Arm Medium",
  "Off Spin",
  "Leg break",
  "Left Arm Orthodox",
  "Left Arm Chinaman",
  "I Do Not Bowl",
];
const MAX_PHOTO_SIZE = 10 * 1024 * 1024;
// Leave headroom below Vercel's 4.5 MB request-body limit.
const MAX_REQUEST_SIZE = 4_400_000;
const inputClassName =
  "mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-white px-4 font-normal text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-fuchsia-500 focus:ring-4 focus:ring-fuchsia-100";

const fieldErrorMessages: Record<string, string> = {
  first_name: "Please enter your first name.",
  last_name: "Please enter your last name.",
  phone_number: "Enter your 10-digit WhatsApp number, without +91.",
  its_id: "Enter your 8-digit ITS ID.",
  age: "Enter an age from 1 to 100.",
  photo: "Choose a JPG or PNG photo up to 10 MB.",
};

type PhotoPreparationResult = { file: File } | { error: string };
type PhotoPreparation = {
  photo: File;
  image: HTMLImageElement;
  dimensions: PhotoDimensions;
  zoom: number;
  offset: CropOffset;
  result: Promise<PhotoPreparationResult>;
};

function clampCropOffset(value: number, maxOffset: number) {
  return Math.min(maxOffset, Math.max(-maxOffset, value));
}

function SelectField({
  label,
  name,
  options,
  icon,
  placeholder,
  invalid,
  onValueChange,
}: {
  label: string;
  name: string;
  options: string[];
  icon: string;
  placeholder?: string;
  invalid: boolean;
  onValueChange: () => void;
}) {
  const [value, setValue] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const keyboardNavigationRef = useRef(true);
  const id = useId();
  const labelId = `${id}-label`;
  const triggerId = `${id}-trigger`;
  const listboxId = `${id}-listbox`;
  const errorId = `${id}-error`;
  const selectedIndex = options.indexOf(value);
  const activeOptionId = `${listboxId}-option-${activeIndex}`;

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
    onValueChange();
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
      className="relative block text-sm font-bold text-slate-700 sm:col-span-3"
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
      <input type="hidden" name={name} value={value} />
      <button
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
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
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
          invalid
            ? "border-red-300 focus-visible:border-red-400 focus-visible:ring-red-100"
            : isOpen
              ? "border-fuchsia-400 ring-4 ring-fuchsia-100"
              : "border-slate-200"
        }`}
      >
        <span
          id={`${triggerId}-value`}
          className={value ? "text-slate-900" : "text-slate-400"}
        >
          {value || placeholder || `Select ${label}`}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          className={`size-5 text-slate-400 transition-transform duration-200 group-hover:text-fuchsia-700 ${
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
                  <span>{option}</span>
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
      <RegistrationError id={errorId} message={invalid ? `Please choose ${label}.` : undefined} />
    </div>
  );
}

export default function QuadClashRegistrationForm({
  step,
  onStepChange,
}: {
  step: 1 | 2 | 3 | 4;
  onStepChange: (step: 1 | 2 | 3 | 4) => void;
}) {
  const router = useRouter();
  const [registrationOpen, setRegistrationOpen] = useState<boolean | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [photoName, setPhotoName] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const [photoDialogOpen, setPhotoDialogOpen] = useState(false);
  const [photoConfirmed, setPhotoConfirmed] = useState(false);
  const [photoDimensions, setPhotoDimensions] =
    useState<PhotoDimensions | null>(null);
  const [photoZoom, setPhotoZoom] = useState(1);
  const [photoOffset, setPhotoOffset] = useState<CropOffset>({ x: 0, y: 0 });
  const [submitted, setSubmitted] = useState(false);
  const [invalidSelects, setInvalidSelects] = useState<string[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const registrationFieldsRef = useRef<HTMLDivElement>(null);
  const contactFieldsRef = useRef<HTMLDivElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const photoDialogRef = useRef<HTMLDialogElement>(null);
  const photoImageRef = useRef<HTMLImageElement>(null);
  const photoPreparationRef = useRef<PhotoPreparation | null>(null);
  const cropDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const cropPointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchStartRef = useRef<{ distance: number; zoom: number } | null>(null);
  const previewDimensions = photoDimensions ?? {
    width: PHOTO_CROP_SIZE,
    height: PHOTO_CROP_SIZE,
  };
  const cropGeometry = getCropGeometry(
    previewDimensions,
    photoZoom,
    photoOffset
  );

  useEffect(() => {
    let active = true;

    fetch("/api/quadclash100-registration", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.error ?? "Unable to check registration.");
        }
        if (active) setRegistrationOpen(result.enabled);
      })
      .catch((error: unknown) => {
        if (active) {
          setRegistrationOpen(false);
          setStatus(
            error instanceof Error
              ? error.message
              : "Unable to check registration."
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!photoPreviewUrl) return;
    return () => URL.revokeObjectURL(photoPreviewUrl);
  }, [photoPreviewUrl]);

  useEffect(() => {
    const dialog = photoDialogRef.current;
    if (!dialog) return;
    if (photoDialogOpen && !dialog.open) dialog.showModal();
    if (!photoDialogOpen && dialog.open) dialog.close();
  }, [photoDialogOpen]);

  function nudgePhotoCrop(x: number, y: number) {
    if (!photoDimensions) return;
    const bounds = getCropGeometry(photoDimensions, photoZoom, { x: 0, y: 0 });
    setPhotoOffset((current) => ({
      x: clampCropOffset(current.x + x, bounds.maxOffsetX),
      y: clampCropOffset(current.y + y, bounds.maxOffsetY),
    }));
  }

  function setPhotoZoomWithinBounds(zoom: number) {
    setPhotoZoom(zoom);
    if (!photoDimensions) return;
    const bounds = getCropGeometry(photoDimensions, zoom, { x: 0, y: 0 });
    setPhotoOffset((current) => ({
      x: clampCropOffset(current.x, bounds.maxOffsetX),
      y: clampCropOffset(current.y, bounds.maxOffsetY),
    }));
  }

  function resetPhotoCrop() {
    setPhotoZoom(1);
    setPhotoOffset({ x: 0, y: 0 });
  }

  function confirmPhoto() {
    const input = photoInputRef.current;
    const photo = input?.files?.[0];
    const form = input?.form;
    const image = photoImageRef.current;
    if (!photo || !form || !image || !photoDimensions) {
      setPhotoError("Wait for the photo preview to finish loading.");
      return;
    }

    const dimensions = photoDimensions;
    const zoom = photoZoom;
    const offset = photoOffset;
    const result: Promise<PhotoPreparationResult> = (async () => {
      const data = new FormData(form);
      data.set("consent", "yes");
      data.set("photo", new File([], photo.name, { type: photo.type }));
      const request = new Request(
        new URL("/api/quadclash100-registration", window.location.origin),
        { method: "POST", body: data }
      );
      const overhead = (await request.arrayBuffer()).byteLength;
      return createCroppedPhoto(image, photo, dimensions, zoom, offset, MAX_REQUEST_SIZE - overhead);
    })().then(
      (file) => ({ file }),
      (error: unknown) => {
        const message = error instanceof Error ? error.message : "Could not prepare your photo. Please choose another.";
        if (photoPreparationRef.current?.result === result) setPhotoError(message);
        return { error: message };
      }
    );
    photoPreparationRef.current = { photo, image, dimensions, zoom, offset, result };
    setPhotoConfirmed(true);
    setPhotoDialogOpen(false);
    setStatus("");
  }

  function cancelPhotoDialog() {
    setPhotoDialogOpen(false);
    if (photoConfirmed) return;
    if (photoInputRef.current) {
      photoInputRef.current.value = "";
      photoInputRef.current.setCustomValidity("");
    }
    setPhotoName("");
    setPhotoError("");
    setPhotoPreviewUrl("");
    setPhotoDimensions(null);
    setPhotoZoom(1);
    setPhotoOffset({ x: 0, y: 0 });
  }

  function endPhotoPointer(pointerId: number) {
    const pointers = cropPointersRef.current;
    pointers.delete(pointerId);
    if (pointers.size < 2) pinchStartRef.current = null;

    const remaining = Array.from(pointers.entries())[0];
    if (!remaining || !photoDimensions) {
      cropDragRef.current = null;
      return;
    }

    cropDragRef.current = {
      pointerId: remaining[0],
      startX: remaining[1].x,
      startY: remaining[1].y,
      originX: photoOffset.x,
      originY: photoOffset.y,
    };
  }

  function clearSelectError(name: string) {
    setInvalidSelects((current) => current.filter((field) => field !== name));
  }

  function clearFieldError(name: string) {
    setFieldErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }

  function handleNumericInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    input.value = input.value.replace(/\D/g, "");
    clearFieldError(input.name);
  }

  function validateFields(container: HTMLDivElement | null) {
    setStatus("");
    const inputs = container?.querySelectorAll<HTMLInputElement>("input[required]");
    if (!inputs) {
      setStatus("Unable to validate your details. Please try again.");
      return false;
    }
    for (const input of inputs) {
      if (
        !input.checkValidity() ||
        ((input.name === "first_name" || input.name === "last_name") && !input.value.trim())
      ) {
        setFieldErrors({
          [input.name]: input.name === "photo" && photoError
            ? photoError
            : fieldErrorMessages[input.name] ?? "Please check this field.",
        });
        input.focus();
        return false;
      }
    }
    setFieldErrors({});
    return true;
  }

  function validateRegistrationFields(form: HTMLFormElement) {
    if (!validateFields(registrationFieldsRef.current)) return false;
    const formData = new FormData(form);
    const requiredSelects = [
      "season1_team",
      "role",
      "batting_style",
      "bowling_style",
    ];
    const missingSelects = requiredSelects.filter((name) => !formData.get(name));
    setInvalidSelects(missingSelects);
    if (missingSelects.length > 0) {
      form
        .querySelector<HTMLButtonElement>(
          `[data-select-trigger="${missingSelects[0]}"]`
        )
        ?.focus();
      return false;
    }

    if (!photoConfirmed) {
      setStatus("Please confirm your photo before continuing.");
      return false;
    }
    if (photoError) {
      setStatus(photoError);
      return false;
    }
    return true;
  }

  function openExistingSummary(formData: FormData) {
    sessionStorage.setItem(SUMMARY_CONTACT_STORAGE_KEY, JSON.stringify({
      phone_number: formData.get("phone_number"),
      its_id: formData.get("its_id"),
    }));
    router.replace("/tournaments/quadclash100/registration/summary");
  }

  async function submitRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (step === 2) {
      if (!validateFields(contactFieldsRef.current)) return;
      const formData = new FormData(form);
      setBusy(true);
      try {
        const response = await fetch("/api/quadclash100-registration/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phone_number: formData.get("phone_number"),
            its_id: formData.get("its_id"),
          }),
          cache: "no-store",
        });
        const result: unknown = await response.json();
        const data = typeof result === "object" && result !== null
          ? Object.fromEntries(Object.entries(result))
          : {};
        if (!response.ok) {
          if (response.status === 403) setRegistrationOpen(false);
          throw new Error(typeof data.error === "string" ? data.error : "Unable to check registration. Please try again.");
        }
        if (typeof data.registered !== "boolean") {
          throw new Error("Unable to check registration. Please try again.");
        }
        if (data.registered) openExistingSummary(formData);
        else onStepChange(3);
      } catch (error) {
        setStatus(error instanceof Error ? error.message : "Unable to check registration. Please try again.");
      } finally {
        setBusy(false);
      }
      return;
    }
    if (step === 3) {
      if (validateRegistrationFields(form)) onStepChange(4);
      return;
    }
    if (step !== 4) return;
    const consent = form.querySelector<HTMLInputElement>('input[name="consent"]');
    if (!consent) {
      setStatus("Unable to validate consent. Please try again.");
      return;
    }
    if (!consent.checkValidity()) {
      setFieldErrors({ consent: "Please agree to the player consent terms before submitting." });
      consent.focus();
      return;
    }

    const formData = new FormData(form);
    const phone = String(formData.get("phone_number") ?? "").replace(/\D/g, "");
    formData.set("phone_number", phone);

    setBusy(true);
    setStatus("");
    let saved = false;
    try {
      if (photoError) {
        throw new Error(photoError);
      }

      const photo = formData.get("photo");
      const image = photoImageRef.current;
      if (
        !(photo instanceof File) ||
        !image ||
        !photoDimensions ||
        image.naturalWidth === 0
      ) {
        throw new Error("Wait for the photo preview to finish loading.");
      }

      const requestUrl = new URL("/api/quadclash100-registration", window.location.origin);
      formData.set("photo", new File([], photo.name, { type: photo.type }));
      const emptyRequest = new Request(requestUrl, { method: "POST", body: formData });
      const formOverhead = (await emptyRequest.arrayBuffer()).byteLength;
      const photoBudget = MAX_REQUEST_SIZE - formOverhead;
      const preparation = photoPreparationRef.current;
      let croppedPhoto: File;
      if (
        preparation &&
        preparation.photo === photoInputRef.current?.files?.[0] &&
        preparation.image === image &&
        preparation.dimensions === photoDimensions &&
        preparation.zoom === photoZoom &&
        preparation.offset.x === photoOffset.x &&
        preparation.offset.y === photoOffset.y
      ) {
        const prepared = await preparation.result;
        if ("error" in prepared) throw new Error(prepared.error);
        croppedPhoto = prepared.file.size <= photoBudget
          ? prepared.file
          : await createCroppedPhoto(image, photo, photoDimensions, photoZoom, photoOffset, photoBudget);
      } else {
        croppedPhoto = await createCroppedPhoto(image, photo, photoDimensions, photoZoom, photoOffset, photoBudget);
      }
      formData.set("photo", croppedPhoto, photo.name);

      const request = new Request(requestUrl, {
        method: "POST",
        body: formData,
      });
      if ((await request.clone().arrayBuffer()).byteLength > MAX_REQUEST_SIZE) {
        throw new Error("Your registration is too large to submit. Please choose a smaller photo.");
      }
      const response = await fetch(request);
      saved = response.ok;
      let result: unknown;
      try {
        result = await response.json();
      } catch {
        if (saved) {
          setStatus("Your registration was saved, but its summary link is unavailable. Please contact the organizers.");
          setSubmitted(true);
          return;
        }
        throw new Error("Registration could not be submitted. Please try again.");
      }
      const data = typeof result === "object" && result !== null
        ? Object.fromEntries(Object.entries(result))
        : {};
      if (!response.ok) {
        if (response.status === 403) setRegistrationOpen(false);
        if (response.status === 409) {
          openExistingSummary(formData);
          return;
        }
        throw new Error(typeof data.error === "string" ? data.error : "Registration could not be submitted.");
      }
      if (typeof data.summaryToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(data.summaryToken)) {
        setStatus("Your registration was saved, but its summary link is unavailable. Please contact the organizers.");
        setSubmitted(true);
        return;
      }
      router.replace(
        `/tournaments/quadclash100/registration/summary#${data.summaryToken}`
      );
    } catch (error) {
      if (saved) {
        setStatus("Your registration was saved, but its summary link is unavailable. Please contact the organizers.");
        setSubmitted(true);
      } else {
        setStatus(
          error instanceof Error
            ? error.message
            : "Registration could not be submitted."
        );
      }
    } finally {
      if (!saved) setBusy(false);
    }
  }

  if (submitted) {
    return (
      <section
        role="status"
        className="mt-7 rounded-[2rem] border border-emerald-200 bg-white p-6 shadow-xl shadow-emerald-950/5 sm:p-9"
      >
        <h2 className="text-2xl font-black tracking-tight text-emerald-800">
          Registration successful
        </h2>
        <p className="mt-3 text-slate-600">
          For any changes, please contact the Quad Clash organizers.
        </p>
        <RegistrationError message={status} />
      </section>
    );
  }

  if (registrationOpen !== true) {
    return (
      <div hidden={step === 1}>
      <section className="mt-7 rounded-[2rem] border border-white/80 bg-white/95 p-6 shadow-xl shadow-indigo-950/5 sm:p-9">
        <span className="rounded-full bg-fuchsia-50 px-3 py-1.5 text-[11px] font-black uppercase tracking-[0.16em] text-fuchsia-800">
          Registration closed
        </span>
        <p className="mt-4 text-base leading-7 text-slate-600">
          Registration dates to be announced soon.
        </p>
        <RegistrationError message={status} />
      </section>
      <button
        type="button"
        onClick={() => onStepChange(1)}
        className="mt-4 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-bold text-slate-700"
      >
        ← Back To Tournament Details
      </button>
      </div>
    );
  }

  return (
    <div hidden={step === 1}>
    <section className="relative mt-7 overflow-visible rounded-[2rem] border border-white/80 bg-white/95 shadow-2xl shadow-indigo-950/10 backdrop-blur-sm">
      <header className="relative overflow-hidden rounded-t-[2rem] border-b border-slate-100 bg-gradient-to-br from-white via-white to-fuchsia-50/80 px-4 py-5 sm:px-7 sm:py-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-20 size-56 rounded-full bg-fuchsia-200/40 blur-3xl"
        />
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-fuchsia-100 bg-white/80 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-fuchsia-800 shadow-sm">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-fuchsia-500" />
              Player entry · Season 2
            </p>
            <h2 className="mt-3 text-2xl font-black tracking-tight text-slate-950 sm:text-3xl">
              {step === 2 ? "Contact Info" : step === 3 ? "Player Profile" : "Player consent"}
            </h2>
          </div>
          <div className="rounded-xl border border-white bg-white/80 px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm">
            <span aria-hidden="true" className="mr-2 text-base font-black text-red-500">
              *
            </span>
            All fields required
          </div>
        </div>
      </header>

      <form onSubmit={submitRegistration} noValidate className="space-y-5 p-4 sm:p-6">
        <div ref={contactFieldsRef} hidden={step !== 2}>
        <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-2 sm:grid-cols-2 sm:gap-4">
          <label className="block text-[11px] font-extrabold text-slate-700 sm:text-[13px] sm:tracking-wide">
            <span className="flex h-5 items-center gap-1 whitespace-nowrap sm:gap-2">
              <span aria-hidden="true" className="hidden text-base sm:inline">📱</span> WhatsApp Number
              <span aria-hidden="true" className="text-base font-black text-red-500">*</span>
            </span>
            <span className="mt-1.5 flex h-11 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition focus-within:border-fuchsia-500 focus-within:ring-4 focus-within:ring-fuchsia-100">
              <span className="flex items-center border-r border-slate-200 bg-slate-50 px-2 text-slate-600 sm:px-3">
                +91
              </span>
              <input
                name="phone_number"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                required
                pattern="[0-9]{10}"
                minLength={10}
                maxLength={10}
                aria-invalid={Boolean(fieldErrors.phone_number) || undefined}
                aria-describedby={fieldErrors.phone_number ? "phone-error" : undefined}
                onChange={handleNumericInput}
                className="min-w-0 flex-1 bg-transparent px-1.5 text-[13px] font-normal text-slate-900 outline-none sm:px-4 sm:text-base"
              />
            </span>
            <RegistrationError id="phone-error" message={fieldErrors.phone_number} />
          </label>
          <label className="block text-xs font-extrabold tracking-wide text-slate-700 sm:text-[13px]">
            <span className="flex h-5 items-center gap-1 sm:gap-2">
              <span aria-hidden="true" className="hidden sm:inline">🪪</span> ITS ID
              <span aria-hidden="true" className="text-base font-black text-red-500">*</span>
            </span>
            <input
              name="its_id"
              type="text"
              inputMode="numeric"
              required
              pattern="[0-9]{8}"
              minLength={8}
              maxLength={8}
              aria-invalid={Boolean(fieldErrors.its_id) || undefined}
              aria-describedby={fieldErrors.its_id ? "its-id-error" : undefined}
              onChange={handleNumericInput}
              className={inputClassName}
            />
            <RegistrationError id="its-id-error" message={fieldErrors.its_id} />
          </label>
        </div>
        </div>
        <div ref={registrationFieldsRef} hidden={step !== 3}>
        <div className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-6">
          <div className="col-span-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.65fr)] gap-x-2 sm:col-span-6 sm:grid-cols-3 sm:gap-x-4">
          <label className="block text-xs font-extrabold tracking-wide text-slate-700 sm:text-[13px]">
            <span className="flex items-center gap-1 sm:gap-2">
              <span aria-hidden="true" className="hidden sm:inline">👤</span> First Name
              <span aria-hidden="true" className="text-base font-black text-red-500">*</span>
            </span>
            <input
              name="first_name"
              type="text"
              required
              maxLength={100}
              autoComplete="given-name"
              aria-invalid={Boolean(fieldErrors.first_name) || undefined}
              aria-describedby={fieldErrors.first_name ? "first-name-error" : undefined}
              onChange={() => clearFieldError("first_name")}
              className={inputClassName}
            />
            <RegistrationError id="first-name-error" message={fieldErrors.first_name} />
          </label>
          <label className="block text-xs font-extrabold tracking-wide text-slate-700 sm:text-[13px]">
            <span className="flex items-center gap-1 sm:gap-2">
              <span aria-hidden="true" className="hidden sm:inline">🪪</span> Last Name
              <span aria-hidden="true" className="text-base font-black text-red-500">*</span>
            </span>
            <input
              name="last_name"
              type="text"
              required
              maxLength={100}
              autoComplete="family-name"
              aria-invalid={Boolean(fieldErrors.last_name) || undefined}
              aria-describedby={fieldErrors.last_name ? "last-name-error" : undefined}
              onChange={() => clearFieldError("last_name")}
              className={inputClassName}
            />
            <RegistrationError id="last-name-error" message={fieldErrors.last_name} />
          </label>
          <label className="block text-xs font-extrabold tracking-wide text-slate-700 sm:text-[13px]">
            <span className="flex items-center gap-1 sm:gap-2">
              <span aria-hidden="true" className="hidden sm:inline">🎂</span> Age
              <span aria-hidden="true" className="text-base font-black text-red-500">*</span>
            </span>
            <input
              name="age"
              type="text"
              required
              pattern="0*(?:[1-9][0-9]?|100)"
              inputMode="numeric"
              aria-invalid={Boolean(fieldErrors.age) || undefined}
              aria-describedby={fieldErrors.age ? "age-error" : undefined}
              onChange={handleNumericInput}
              className={inputClassName}
            />
            <RegistrationError id="age-error" message={fieldErrors.age} />
          </label>
          </div>
          <SelectField
            label="Season 1 Team"
            name="season1_team"
            options={teams}
            icon="🏏"
            placeholder="Select Season 1 Team"
            invalid={invalidSelects.includes("season1_team")}
            onValueChange={() => clearSelectError("season1_team")}
          />
          <SelectField
            label="Role"
            name="role"
            options={roles}
            icon="🏏"
            invalid={invalidSelects.includes("role")}
            onValueChange={() => clearSelectError("role")}
          />
          <SelectField
            label="Batting Style"
            name="batting_style"
            options={battingStyles}
            icon="🏏"
            invalid={invalidSelects.includes("batting_style")}
            onValueChange={() => clearSelectError("batting_style")}
          />
          <SelectField
            label="Bowling Style"
            name="bowling_style"
            options={bowlingStyles}
            icon="🏏"
            invalid={invalidSelects.includes("bowling_style")}
            onValueChange={() => clearSelectError("bowling_style")}
          />
          <div className="col-span-2 sm:col-span-6">
            <div className="block text-[13px] font-extrabold tracking-wide text-slate-700">
              <span
                id="player-photo-label"
                className="flex items-center gap-2"
              >
                <span aria-hidden="true">📸</span> Player Photo (JPG or PNG, up
                to 10 MB)
                <span aria-hidden="true" className="text-base font-black text-red-500">*</span>
              </span>
              <input
                ref={photoInputRef}
                aria-labelledby="player-photo-label"
                name="photo"
                type="file"
                accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                required
                aria-invalid={Boolean(photoError || fieldErrors.photo) || undefined}
                aria-describedby={photoError || fieldErrors.photo ? "player-photo-error" : undefined}
                onChange={(event) => {
                  photoPreparationRef.current = null;
                  clearFieldError("photo");
                  const photo = event.currentTarget.files?.[0];
                  const message =
                    photo && photo.size > MAX_PHOTO_SIZE
                      ? "Player photo must be 10 MB or smaller."
                      : photo &&
                          !["image/jpeg", "image/png"].includes(photo.type)
                        ? "Choose a JPG or PNG photo."
                        : "";
                  event.currentTarget.setCustomValidity(message);
                  setPhotoName(photo?.name ?? "");
                  setPhotoError(message);
                  const previewUrl =
                    photo && !message ? URL.createObjectURL(photo) : "";
                  setPhotoPreviewUrl(previewUrl);
                  setPhotoConfirmed(false);
                  setPhotoDialogOpen(Boolean(previewUrl));
                  setPhotoDimensions(null);
                  photoImageRef.current = null;
                  cropDragRef.current = null;
                  cropPointersRef.current.clear();
                  pinchStartRef.current = null;
                  setPhotoZoom(1);
                  setPhotoOffset({ x: 0, y: 0 });
                  setStatus("");
                }}
                className="mt-1.5 block w-full rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-2.5 text-sm font-normal shadow-sm transition hover:border-fuchsia-300 hover:bg-fuchsia-50/40 file:mr-3 file:rounded-xl file:border-0 file:bg-fuchsia-100 file:px-3 file:py-2 file:font-bold file:text-fuchsia-800 file:transition hover:file:bg-fuchsia-200"
              />
            </div>

            <RegistrationError id="player-photo-error" message={photoError || fieldErrors.photo} />
            {photoPreviewUrl && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3">
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-emerald-900">
                    {photoConfirmed ? "Photo confirmed" : "Photo selected"}
                  </p>
                  <p className="truncate text-xs font-medium text-emerald-800">
                    {photoName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    photoPreparationRef.current = null;
                    setPhotoDialogOpen(true);
                  }}
                  className="shrink-0 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-bold text-emerald-900 shadow-sm transition hover:bg-emerald-100"
                >
                  {photoConfirmed ? "Preview Or Edit" : "Confirm Photo"}
                </button>
              </div>
            )}

            <dialog
              ref={photoDialogRef}
              aria-labelledby="photo-dialog-title"
              aria-describedby="photo-dialog-description"
              onCancel={(event) => {
                event.preventDefault();
                cancelPhotoDialog();
              }}
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  cancelPhotoDialog();
                }
              }}
              className="m-auto max-h-[90dvh] w-[calc(100%-1rem)] max-w-lg overflow-y-auto rounded-3xl border-0 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60"
            >
              <div className="p-4 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2
                      id="photo-dialog-title"
                      className="text-base font-extrabold text-slate-900"
                    >
                      Confirm your photo
                    </h2>
                    <p
                      id="photo-dialog-description"
                      className="mt-1 text-xs font-medium text-slate-500"
                    >
                      Adjust the square crop, then confirm to use this photo.
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close photo preview"
                    onClick={cancelPhotoDialog}
                    className="flex size-9 shrink-0 items-center justify-center rounded-full border border-slate-200 text-lg font-bold text-slate-500 transition hover:bg-slate-100"
                  >
                    ×
                  </button>
                </div>

                <div className="mt-5 flex items-center justify-center gap-3">
                  <div
                    role="group"
                    aria-label="Photo crop area. Drag to move the photo, pinch to zoom, or use arrow keys to reposition it."
                    tabIndex={0}
                    onKeyDown={(event) => {
                      const step = event.shiftKey ? 24 : 12;
                      const movement = {
                        ArrowLeft: { x: -step, y: 0 },
                        ArrowRight: { x: step, y: 0 },
                        ArrowUp: { x: 0, y: -step },
                        ArrowDown: { x: 0, y: step },
                      }[event.key];
                      if (!movement) return;
                      event.preventDefault();
                      nudgePhotoCrop(movement.x, movement.y);
                    }}
                    onPointerDown={(event) => {
                      if (!photoDimensions) return;
                      event.currentTarget.setPointerCapture(event.pointerId);
                      const pointers = cropPointersRef.current;
                      pointers.set(event.pointerId, {
                        x: event.clientX,
                        y: event.clientY,
                      });
                      if (pointers.size >= 2) {
                        const [first, second] = Array.from(pointers.values());
                        pinchStartRef.current = {
                          distance: Math.hypot(
                            first.x - second.x,
                            first.y - second.y
                          ),
                          zoom: photoZoom,
                        };
                        cropDragRef.current = null;
                      } else {
                        cropDragRef.current = {
                          pointerId: event.pointerId,
                          startX: event.clientX,
                          startY: event.clientY,
                          originX: photoOffset.x,
                          originY: photoOffset.y,
                        };
                      }
                    }}
                    onPointerMove={(event) => {
                      const pointers = cropPointersRef.current;
                      if (pointers.has(event.pointerId)) {
                        pointers.set(event.pointerId, {
                          x: event.clientX,
                          y: event.clientY,
                        });
                      }
                      if (pointers.size >= 2 && pinchStartRef.current) {
                        const [first, second] = Array.from(pointers.values());
                        const start = pinchStartRef.current;
                        if (start.distance > 0) {
                          const distance = Math.hypot(
                            first.x - second.x,
                            first.y - second.y
                          );
                          setPhotoZoomWithinBounds(
                            Math.min(
                              3,
                              Math.max(1, start.zoom * (distance / start.distance))
                            )
                          );
                        }
                        return;
                      }

                      const drag = cropDragRef.current;
                      if (
                        !drag ||
                        drag.pointerId !== event.pointerId ||
                        !photoDimensions
                      ) {
                        return;
                      }
                      const bounds = getCropGeometry(
                        photoDimensions,
                        photoZoom,
                        { x: 0, y: 0 }
                      );
                      setPhotoOffset({
                        x: clampCropOffset(
                          drag.originX + event.clientX - drag.startX,
                          bounds.maxOffsetX
                        ),
                        y: clampCropOffset(
                          drag.originY + event.clientY - drag.startY,
                          bounds.maxOffsetY
                        ),
                      });
                    }}
                    onPointerUp={(event) => {
                      endPhotoPointer(event.pointerId);
                    }}
                    onPointerCancel={(event) => {
                      endPhotoPointer(event.pointerId);
                    }}
                    className="relative size-44 shrink-0 touch-none select-none overflow-hidden rounded-2xl bg-slate-950 shadow-lg ring-1 ring-slate-200 outline-none focus-visible:ring-4 focus-visible:ring-fuchsia-200"
                  >
                    {photoPreviewUrl && (
                      <Image
                        key={photoPreviewUrl}
                        ref={photoImageRef}
                        src={photoPreviewUrl}
                        alt=""
                        width={Math.ceil(cropGeometry.width)}
                        height={Math.ceil(cropGeometry.height)}
                        unoptimized
                        draggable={false}
                        onLoad={(event) => {
                          const image = event.currentTarget;
                          setPhotoDimensions({
                            width: image.naturalWidth,
                            height: image.naturalHeight,
                          });
                        }}
                        onError={() => {
                          setPhotoError(
                            "This photo could not be previewed. Please choose another JPG or PNG."
                          );
                        }}
                        style={{
                          position: "absolute",
                          left: cropGeometry.left,
                          top: cropGeometry.top,
                          width: cropGeometry.width,
                          height: cropGeometry.height,
                          maxWidth: "none",
                          pointerEvents: "none",
                          userSelect: "none",
                        }}
                      />
                    )}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-2 rounded-xl border border-white/90 shadow-[inset_0_0_0_1px_rgba(15,23,42,0.12)]"
                    />
                  </div>

                  <div className="flex h-44 flex-col items-center justify-between py-1">
                    <span className="text-[10px] font-black text-slate-500">
                      3×
                    </span>
                    <input
                      type="range"
                      aria-label="Zoom photo crop"
                      min="1"
                      max="3"
                      step="0.05"
                      value={photoZoom}
                      disabled={!photoDimensions}
                      onChange={(event) =>
                        setPhotoZoomWithinBounds(Number(event.target.value))
                      }
                      style={{ writingMode: "vertical-lr", direction: "rtl" }}
                      className="h-32 w-2 accent-fuchsia-700 disabled:opacity-50"
                    />
                    <span className="text-[10px] font-black text-slate-500">
                      1×
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs leading-5 text-slate-500">
                    Drag the photo to move it. Pinch to zoom on mobile, or use
                    the vertical slider. You can also focus the preview and use
                    arrow keys.
                  </p>
                  <button
                    type="button"
                    disabled={!photoDimensions}
                    onClick={resetPhotoCrop}
                    className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Reset Crop
                  </button>
                </div>

                <RegistrationError message={photoError} />

                <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={cancelPhotoDialog}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 transition hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!photoDimensions || Boolean(photoError)}
                    onClick={confirmPhoto}
                    className="rounded-xl bg-fuchsia-700 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-fuchsia-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Use This Photo
                  </button>
                </div>
              </div>
            </dialog>
          </div>
        </div>
        <p className="mt-5 text-xs leading-5 text-slate-500">
          Player photos are stored in public image storage so the tournament
          team can share each registered player’s photo.
        </p>
        </div>

        <div hidden={step !== 4}>
        <fieldset className="rounded-3xl border border-fuchsia-100 bg-gradient-to-br from-fuchsia-50/80 to-white p-5 shadow-sm sm:p-6">
          <legend className="px-2 text-base font-black text-slate-900">
            <span aria-hidden="true">✅ </span>Consent Form
          </legend>
          <div className="space-y-4 text-sm leading-7 text-slate-700">
            <p>
              Our beloved Aqa Maula (TUS) has always guided us to lead a pure
              and disciplined life, free from muḥarramāt such as{" "}
              <strong>
                smoking, alcohol, tobacco, vaping, and other prohibited
                substances.
              </strong>{" "}
              As this is a religious and community-based tournament, it is our
              humble effort to embrace and uphold Maula’s noble
              teachings—creating an environment of respect, purity, and
              brotherhood.
            </p>
            <p>
              In this spirit, I sincerely commit to avoiding all forms of
              muḥarramāt during the tournament and at the venue. I understand
              that maintaining this sanctity is essential to the values our
              event represents.
            </p>
            <p>
              <strong>
                I also understand that players are not permitted to request or
                collect the entry fee from team owners.
              </strong>{" "}
              The entry process is managed as per tournament guidelines, and
              maintaining this clarity and respect is important for the smooth
              conduct of the event. In the event of any such instance, I
              acknowledge that the player concerned may be replaced
              immediately.
            </p>
            <p>
              In the rare event of non-compliance with the above guidelines, I
              acknowledge that it may lead to disqualification and a permanent
              restriction from participating in future tournaments, and that no
              refund will be applicable.
            </p>
            <p>
              I agree to receive tournament updates through WhatsApp messages
              at the WhatsApp number provided during registration.
            </p>
            <p>
              I have read, understood, and wholeheartedly agree to uphold these
              values throughout the tournament.
            </p>
          </div>
          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-fuchsia-100 bg-white p-4 text-sm font-bold leading-6 text-slate-800">
            <input
              name="consent"
              type="checkbox"
              value="yes"
              required
              aria-invalid={Boolean(fieldErrors.consent) || undefined}
              aria-describedby={fieldErrors.consent ? "consent-error" : undefined}
              onChange={() => clearFieldError("consent")}
              className="mt-1 size-4 accent-fuchsia-700"
            />
            I have read, understood, and agree to the player consent terms above.
            <span aria-hidden="true" className="text-base font-black text-red-500">*</span>
          </label>
          <RegistrationError id="consent-error" message={fieldErrors.consent} />
        </fieldset>
        </div>

        <RegistrationError message={status} />

        <div className="flex flex-col-reverse gap-3 sm:flex-row">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setStatus("");
            onStepChange(step === 4 ? 3 : step === 3 ? 2 : 1);
          }}
          className="rounded-2xl border border-slate-200 bg-white px-6 py-4 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
        >
          ← Back
        </button>
        <button
          type="submit"
          disabled={busy}
          className="group inline-flex w-full items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-indigo-800 via-indigo-700 to-fuchsia-700 px-7 py-4 text-sm font-black text-white shadow-lg shadow-fuchsia-900/15 transition duration-200 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-fuchsia-900/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {busy
            ? step === 2 ? "Checking Details…" : "Submitting Registration…"
            : step === 2 ? "Continue To Player Profile"
              : step === 3 ? "Continue To Consent"
                : "Submit Registration"}
          {!busy && (
            <span
              aria-hidden="true"
              className="transition-transform group-hover:translate-x-1"
            >
              →
            </span>
          )}
        </button>
        </div>
      </form>
    </section>
    </div>
  );
}
