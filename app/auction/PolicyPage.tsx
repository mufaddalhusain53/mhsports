import Link from "next/link";

export default function PolicyPage({ title, children }: Readonly<{ title: string; children: React.ReactNode }>) {
  return <main className="min-h-screen bg-[#f4f6fa] text-slate-950">
    <header className="bg-[#091629] text-white">
      <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8 sm:py-14">
        <Link href="/auction" className="text-sm font-bold text-orange-300 hover:text-orange-200">← Beyond Auctions</Link>
        <h1 className="mt-6 text-3xl font-black tracking-tight sm:text-4xl">{title}</h1>
      </div>
    </header>
    <div className="mx-auto max-w-4xl px-5 py-8 sm:px-8 sm:py-12">
      <article className="space-y-8 rounded-2xl border border-slate-200 bg-white p-6 text-sm leading-7 text-slate-700 shadow-sm sm:p-10 sm:text-base">
        {children}
      </article>
      <nav aria-label="Privacy links" className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm font-bold text-slate-600">
        <Link href="/auction/privacy" className="hover:text-orange-700">Privacy policy</Link>
        <Link href="/auction/datadeletion" className="hover:text-orange-700">Data deletion</Link>
      </nav>
    </div>
  </main>;
}
