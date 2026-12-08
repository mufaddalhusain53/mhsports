export default function RegistrationError({
  id,
  message,
}: {
  id?: string;
  message?: string;
}) {
  if (!message) return null;
  return (
    <span id={id} role="alert" className="mt-2 flex w-full items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold leading-5 text-rose-800">
      <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center rounded-full bg-rose-200 font-black text-rose-900">!</span>
      <span>{message}</span>
    </span>
  );
}
