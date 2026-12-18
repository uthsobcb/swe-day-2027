"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useForm, useWatch, type FieldErrors, type UseFormRegister } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, FlaskConical, KeyRound, Loader2, Mail, PartyPopper, Ticket, Trophy, Users } from "lucide-react";
import { categoryLabel, getSegment, segments } from "@/config/segments";
import { defaultWorkflow } from "@/config/workflows";
import { event } from "@/config/event";
import { categories, registrationSchema, stepFields, stepIssues, type Registration } from "@/lib/registration";
import { DRAFT_KEY, parseDraft, serializeDraft } from "@/lib/registration-draft";
import { accentFg, accentHex, cn } from "@/lib/accent";
import { SegmentArt } from "@/components/illustrations/SegmentArt";
import { Announce } from "@/components/ui/primitives";
import { Checkout } from "@/components/payment/Checkout";
import { useServiceQuery } from "@/hooks/use-service";
import { api, ServiceError } from "@/services";
import { useDemoStore } from "@/stores/demo-store";
import { DEMO_MODE } from "@/lib/demo-mode";
import { PhotoPicker } from "@/features/portal-core/PhotoCropper";
import { StrengthMeter } from "@/features/portal-core/password";
import { Confetti } from "@/features/portal-core/Confetti";

const steps = ["Personal", "Joining", "Extras", "Account", "Review"];
const legends = ["Who are you?", "How are you joining?", "A few more details.", "Set up your account.", "Review & confirm."];
const included = event.registration.fees?.freeSegments ?? [];
const competitions = segments.filter((s) => !included.includes(s.slug));
const isCompetition = (slug: string) => competitions.some((s) => s.slug === slug);
const inputBase = "h-13 w-full rounded-2xl border-[2.5px] bg-paper px-4 text-base outline-none transition focus:-translate-y-0.5 focus:shadow-hard-sm";

function Err({ id, msg }: { id: string; msg?: string }) {
  return msg ? <p id={id} role="alert" className="mt-1.5 flex items-center gap-1 text-sm font-semibold text-[#B42318]"><AlertTriangle className="size-4" />{msg}</p> : null;
}

function Field({ label, name, register, errors, type = "text", autoComplete, placeholder, optional }: {
  label: string; name: keyof Registration; register: UseFormRegister<Registration>; errors: FieldErrors<Registration>;
  type?: string; autoComplete?: string; placeholder?: string; optional?: boolean;
}) {
  const err = errors[name]?.message as string | undefined;
  return (
    <div>
      <label htmlFor={name} className="mono-label mb-1.5 block">{label}{optional && <span className="text-ink/50"> · optional</span>}</label>
      <input id={name} type={type} autoComplete={autoComplete} placeholder={placeholder} aria-invalid={!!err} aria-describedby={err ? `${name}-err` : undefined} {...register(name)} className={cn(inputBase, err ? "border-coral" : "border-ink")} />
      <Err id={`${name}-err`} msg={err} />
    </div>
  );
}

type Done = { ref: string; passNo: string | null; approved: boolean; email: string; passwordless: boolean };

export function RegisterFlow({ preselect }: { preselect?: string }) {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [photo, setPhoto] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const reduce = useReducedMotion();

  const form = useForm<Registration>({
    resolver: zodResolver(registrationSchema),
    mode: "onTouched",
    defaultValues: {
      fullName: "", category: "Student", studentId: "", university: event.organizer.university, department: "Software Engineering", batch: "", email: "", phone: "",
      segments: preselect && isCompetition(preselect) ? [preselect] : [],
      tshirt: "", dietary: "", accessibility: "",
      authMethod: "password", password: "", confirm: "",
      terms: false as unknown as true, privacy: false as unknown as true, simulatePayment: true, payMethod: "", payTxn: "",
    },
  });
  const { register, formState: { errors, isSubmitting, isDirty, defaultValues }, setValue, setError, clearErrors, reset, trigger, handleSubmit, control, getValues } = form;
  const v = useWatch({ control }) as Registration;
  const chosen = v.segments ?? [];
  const [wantsToCompete, setWantsToCompete] = useState(false);
  const competing = wantsToCompete || chosen.length > 0;
  const payOptions = useServiceQuery(() => api.getPaymentOptions(), []);
  const payable = !!payOptions.data?.paymentRequired && (payOptions.data?.accounts.length ?? 0) > 0;
  const feeCfg = event.registration.fees;
  const fees = feeCfg && (() => {
    const base = feeCfg.base[({ Student: "student", Faculty: "faculty", Alumni: "alumni", Guest: "guest" } as const)[v.category] ?? "student"];
    const later = chosen.filter((s) => feeCfg.chargedOnApproval.includes(s));
    const charged = chosen.filter((s) => !later.includes(s) && !feeCfg.freeSegments.includes(s)).length;
    return { base, per: feeCfg.perSegment, charged, later, total: base + charged * feeCfg.perSegment };
  })();

  // Unfinished forms survive a closed tab (this browser only, never the password).
  const [draft, setDraft] = useState<"checking" | "none" | "restored">("checking");
  useEffect(() => {
    let found: ReturnType<typeof parseDraft> = null;
    try {
      found = parseDraft(localStorage.getItem(DRAFT_KEY), defaultValues as Registration);
    } catch {
      // Storage blocked: the form still works, it just isn't kept.
    }
    if (found) {
      const { segments: kept } = found.values;
      reset({ ...found.values, segments: [...new Set([...kept.filter(isCompetition), ...(defaultValues?.segments ?? [])])] as string[] }, { keepDefaultValues: true });
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the saved draft, only possible after hydration
      setStep(found.step);
    }
    setDraft(found ? "restored" : "none");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (draft === "checking") return;
    try {
      if (done) localStorage.removeItem(DRAFT_KEY);
      else if (isDirty) localStorage.setItem(DRAFT_KEY, serializeDraft(v, step));
    } catch {
      // Storage blocked or full: nothing to do.
    }
  }, [draft, done, isDirty, v, step]);
  const startOver = () => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Nothing was kept.
    }
    reset();
    setWantsToCompete(false);
    setDraft("none");
    setDir(-1);
    setStep(0);
  };

  const validateStep = async (s: number) => {
    const ok = await trigger(stepFields[s] as never);
    const issues = stepIssues(s, getValues());
    if (s === 1 && competing && chosen.length === 0) issues.push({ field: "segments", message: "Pick at least one competition, or choose Join SWE-DAY" });
    issues.forEach((i) => setError(i.field, { message: i.message }));
    return ok && issues.length === 0;
  };

  const go = async (d: number) => {
    if (d > 0 && !(await validateStep(step))) return;
    setSubmitError(null);
    setDir(d);
    setStep((s) => s + d);
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };

  const onSubmit = handleSubmit(async (data) => {
    setSubmitError(null);
    const issues = stepIssues(4, data);
    if (issues.length) {
      issues.forEach((i) => setError(i.field, { message: i.message }));
      document.querySelector<HTMLInputElement>("input[name=transactionId]")?.focus();
      return;
    }
    try {
      const { participant, ticket } = await api.registerParticipant({
        fullName: data.fullName, studentId: data.studentId || "—", email: data.email, phone: data.phone, department: data.department, university: data.university,
        batch: data.batch || "—", category: data.category, segments: data.segments, tshirt: data.tshirt, dietary: data.dietary, accessibility: data.accessibility, authMethod: data.authMethod,
        // Live mode sends it once to be hashed server-side; the demo service ignores it.
        ...(DEMO_MODE ? {} : { password: data.password }),
        ...(data.payTxn ? { payment: { method: data.payMethod, transactionId: data.payTxn.toUpperCase() } } : {}),
      });
      // Clear the password from form state either way.
      setValue("password", "");
      setValue("confirm", "");
      if (photo) useDemoStore.setState((s) => ({ ephemeral: { ...s.ephemeral, photos: { ...s.ephemeral.photos, [participant.id]: photo } } }));
      const simulate = DEMO_MODE && data.simulatePayment;
      if (simulate) await api.simulateApproval(participant.id);
      setDone({ ref: participant.ref, passNo: ticket?.passNo ?? null, approved: simulate, email: data.email, passwordless: data.authMethod === "passwordless" });
      window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    } catch (e) {
      const payProblem = e instanceof ServiceError && e.details.find((d) => d.path?.startsWith("payment"));
      if (payProblem) {
        setError(payProblem.path === "payment.method" ? "payMethod" : "payTxn", { message: e.message });
      } else if (e instanceof ServiceError && e.code === "conflict") {
        const field = e.details.some((d) => d.path?.includes("studentId")) ? "studentId" : "email";
        setError(field, { message: e.message });
        setDir(-1);
        setStep(0);
      }
      setSubmitError((e as Error).message);
    }
  });

  if (done) return <Confirmation done={done} />;

  return (
    <form onSubmit={onSubmit} noValidate className="relative">
      {DEMO_MODE && <div role="note" className="mb-8 flex items-start gap-3 rounded-2xl border-[2.5px] border-dashed border-ink bg-yellow p-4">
        <FlaskConical className="mt-0.5 size-5 shrink-0" />
        <p><strong>Demo registration.</strong> Registration hasn&apos;t officially opened. This creates a fictional demo account stored only in this browser. Please don&apos;t enter real personal information.</p>
      </div>}

      {draft === "restored" && <div role="status" className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[2.5px] border-ink bg-ice p-4 text-sm">
        <p><strong>Welcome back.</strong> We kept what you filled in, on this device only. Your password is never kept.</p>
        <button type="button" onClick={startOver} className="min-h-11 font-semibold underline">Clear it and start over</button>
      </div>}

      <ol className="mb-10 grid grid-cols-5 gap-2" aria-label="Registration progress">
        {steps.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined}>
            <div className="h-2 overflow-hidden rounded-full border-2 border-ink bg-paper">
              <motion.div className="h-full bg-blue" initial={false} animate={{ width: i <= step ? "100%" : "0%" }} transition={{ duration: reduce ? 0 : 0.5 }} />
            </div>
            <p className={cn("mono-label mt-2 flex items-center gap-1", i === step ? "text-ink" : "text-ink/50")}>
              {i < step ? <Check className="size-3.5" /> : <span>0{i + 1}</span>} <span className="hidden md:inline">{s}</span>
            </p>
          </li>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">Step {step + 1} of {steps.length}: {steps[step]}</p>

      <AnimatePresence mode="wait" custom={dir} initial={false}>
        <motion.fieldset
          key={step}
          custom={dir}
          initial={reduce ? false : { x: dir * 60, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={reduce ? undefined : { x: dir * -60, opacity: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="min-w-0"
        >
          <legend className="font-display mb-6 text-4xl font-bold md:text-5xl">{legends[step]}</legend>

          {step === 0 && (
            <div className="grid gap-5 md:grid-cols-2">
              <div className="md:col-span-2"><Field label="Full name" name="fullName" autoComplete="name" register={register} errors={errors} /></div>
              <div className="md:col-span-2">
                <p id="cat-label" className="mono-label mb-1.5">Participant category</p>
                <div role="radiogroup" aria-labelledby="cat-label" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {categories.map((c) => (
                    <label key={c} className={cn("flex h-12 cursor-pointer items-center justify-center rounded-2xl border-[2.5px] border-ink font-bold transition has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-blue", v.category === c ? "bg-ink text-paper" : "bg-paper hover:-translate-y-0.5")}>
                      <input type="radio" value={c} {...register("category")} className="sr-only" />{c}
                    </label>
                  ))}
                </div>
              </div>
              <Field label={v.category === "Faculty" ? "Staff ID" : "Student ID"} name="studentId" register={register} errors={errors} placeholder={v.category === "Faculty" ? "Your staff ID" : "e.g. 0242xxxxxxx"} optional={v.category === "Alumni" || v.category === "Guest"} />
              <Field label="Batch" name="batch" register={register} errors={errors} optional={v.category !== "Student"} />
              <Field label={v.category === "Guest" ? "Organization" : "University"} name="university" autoComplete="organization" register={register} errors={errors} />
              <Field label="Department" name="department" register={register} errors={errors} />
              <Field label="Email" name="email" type="email" autoComplete="email" register={register} errors={errors} />
              <Field label="Phone" name="phone" type="tel" autoComplete="tel" register={register} errors={errors} placeholder="01XXXXXXXXX" />
            </div>
          )}

          {step === 1 && (
            <>
              <div role="radiogroup" aria-label="How are you joining?" className="grid gap-3 sm:grid-cols-2">
                {([
                  [false, Ticket, "Join SWE-DAY", <>Everything free is included: {included.map((s) => getSegment(s)?.name).join(", ")}. Want to perform in the cultural program? Send your details from your portal later.</>, "No extra cost"],
                  [true, Trophy, "Compete", <>Everything in Join SWE-DAY, plus the competitions you pick.</>, feeCfg ? `+৳${feeCfg.perSegment} per competition` : "Fee to be announced"],
                ] as const).map(([val, Icon, title, desc, price]) => (
                  <label key={title} className={cn("flex cursor-pointer gap-3 rounded-2xl border-[2.5px] border-ink p-4 transition has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-blue", competing === val ? "bg-yellow shadow-hard-sm" : "bg-paper")}>
                    <input type="radio" name="participation" className="sr-only" checked={competing === val} onChange={() => { setWantsToCompete(val); if (!val) setValue("segments", [], { shouldDirty: true }); clearErrors("segments"); }} />
                    <Icon className="mt-0.5 size-5 shrink-0" />
                    <span><span className="font-display block text-xl font-bold">{title}</span><span className="block text-sm text-ink/70">{desc}</span><span className="mt-2 block text-sm font-bold">{price}</span></span>
                  </label>
                ))}
              </div>
              {competing && <>
              <p className="mt-6 mb-4 text-ink/70">Pick as many as you like. Some run in parallel, so check the <Link href="/schedule" target="_blank" className="underline">schedule</Link>. For team events, you&apos;ll create or join a team later in your portal.</p>
              <div role="group" aria-label="Competitions" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {competitions.map((s) => {
                  const on = chosen.includes(s.slug);
                  const dark = s.accent === "navy" || s.accent2 === "navy";
                  const team = defaultWorkflow[s.slug]?.teamBased;
                  return (
                    <label
                      key={s.slug}
                      className={cn("group relative flex cursor-pointer gap-3 rounded-2xl border-[2.5px] border-ink p-3 transition-all has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-blue", on ? "-translate-y-1 shadow-hard" : "bg-paper hover:-translate-y-0.5")}
                      style={on ? { background: dark ? accentHex.navy : accentHex[s.accent], color: dark ? accentHex.paper : accentFg[s.accent] } : undefined}
                    >
                      <input type="checkbox" className="sr-only" checked={on} onChange={() => { setWantsToCompete(true); setValue("segments", on ? chosen.filter((x) => x !== s.slug) : [...chosen, s.slug], { shouldDirty: true, shouldValidate: true }); }} />
                      <span className="grid size-16 shrink-0 place-items-center rounded-xl border-2 border-ink bg-paper p-1"><SegmentArt art={s.art} className="w-full" /></span>
                      <span className="min-w-0 pr-6">
                        <span className="mono-label block opacity-70">{categoryLabel(s.category)}</span>
                        <span className="font-display block leading-tight font-bold">{s.name}</span>
                        <span className="mt-1 flex items-center gap-1 text-xs opacity-80">{team ? <><Users className="size-3" /> Team-based · team formed in portal</> : (s.details.participation ?? "Format: to be announced")}</span>
                        {feeCfg && <span className="mt-1 block text-xs font-bold">+৳{feeCfg.perSegment}{feeCfg.chargedOnApproval.includes(s.slug) ? " if your team is selected" : ""}</span>}
                      </span>
                      <span className={cn("absolute top-2 right-2 grid size-6 place-items-center rounded-full border-2 border-current", on && "bg-ink text-paper")}>{on && <Check className="size-3.5" />}</span>
                    </label>
                  );
                })}
              </div>
              <Err id="segments-err" msg={errors.segments?.message} />
              </>}
              <div aria-live="polite" className="mt-5 flex flex-wrap items-baseline justify-between gap-2 rounded-2xl border-[2.5px] border-ink bg-yellow p-4">
                <span className="mono-label">Registration fee</span>
                {fees ? (
                  <span className="text-right">
                    <span className="font-display text-2xl font-bold">৳{fees.total}</span>
                    <span className="block text-sm text-ink/70">৳{fees.base} registration ({v.category.toLowerCase()}){fees.charged > 0 && <> + ৳{fees.per} × {fees.charged} competition{fees.charged === 1 ? "" : "s"}</>}{fees.later.length > 0 && <>. {fees.later.map((x) => getSegment(x)?.name).join(", ")}: +৳{fees.per} only if your team is selected</>}</span>
                  </span>
                ) : <span className="font-display text-xl font-bold">Not announced yet</span>}
              </div>
            </>
          )}

          {step === 2 && (
            <div className="space-y-8">
              <div className="rounded-2xl border-[2.5px] border-ink bg-ice p-5">
                <p className="mono-label mb-3">Ticket photo · optional</p>
                <PhotoPicker name={v.fullName} value={photo} onChange={setPhoto} />
              </div>
              <div className="grid gap-5 md:grid-cols-2">
                <div>
                  <label htmlFor="tshirt" className="mono-label mb-1.5 block">T-shirt size <span className="text-ink/50">· optional</span></label>
                  <select id="tshirt" {...register("tshirt")} className={cn(inputBase, "border-ink")}>
                    <option value="">Prefer not to say</option>
                    {["XS", "S", "M", "L", "XL", "XXL"].map((s) => <option key={s}>{s}</option>)}
                  </select>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <div role="radiogroup" aria-label="Sign-in method" className="grid gap-3 sm:grid-cols-2">
                {([["password", KeyRound, "Create a password", "Sign in with your email and password."], ["passwordless", Mail, "Email me a sign-in link", "No password. We email a one-time link each time."]] as const).map(([val, Icon, title, desc]) => (
                  <label key={val} className={cn("flex cursor-pointer gap-3 rounded-2xl border-[2.5px] border-ink p-4 transition has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-blue", v.authMethod === val ? "bg-yellow shadow-hard-sm" : "bg-paper")}>
                    <input type="radio" value={val} {...register("authMethod")} className="sr-only" />
                    <Icon className="mt-0.5 size-5 shrink-0" />
                    <span><span className="font-display block font-bold">{title}</span><span className="text-sm text-ink/70">{desc}</span></span>
                  </label>
                ))}
              </div>
              {v.authMethod === "password" ? (
                <div className="grid gap-5 md:grid-cols-2">
                  <div>
                    <Field label="Password" name="password" type="password" autoComplete="new-password" register={register} errors={errors} />
                    <StrengthMeter password={v.password ?? ""} />
                  </div>
                  <Field label="Confirm password" name="confirm" type="password" autoComplete="new-password" register={register} errors={errors} />
                </div>
              ) : (
                <p className="rounded-2xl border-[2.5px] border-dashed border-ink p-4 text-sm">We&apos;ll use <strong>{v.email || "your email"}</strong> for your activation link{DEMO_MODE ? ". In this demo no email is sent" : ": open it to set your password"}.</p>
              )}
              <p className="text-xs text-ink/60">{DEMO_MODE ? "Demo: your password is checked here and then discarded. It is never saved, not even in this browser." : "Your password is sent once over a secure connection and stored only as a one-way hash."}</p>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-6">
              <dl className="grid gap-3 rounded-2xl border-[2.5px] border-ink bg-paper p-5 sm:grid-cols-2">
                {([["Name", v.fullName], ["Category", v.category], ["ID", v.studentId || "—"], ["Batch", v.batch || "—"], ["University", v.university], ["Department", v.department], ["Email", v.email], ["Phone", v.phone], ["T-shirt", v.tshirt || "—"], ["Sign-in", v.authMethod === "password" ? "Password" : "Email link"]] as const).map(([k, val]) => (
                  <div key={k}><dt className="mono-label text-ink/60">{k}</dt><dd className="font-semibold break-words">{val}</dd></div>
                ))}
              </dl>
              <div className="rounded-2xl border-[2.5px] border-ink bg-ice p-5">
                <p className="mono-label">{chosen.length ? "Competing in, plus everything free" : "Join SWE-DAY: included free"}</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {[...chosen, ...included].map((s) => <li key={s} className="rounded-full border-2 border-ink bg-paper px-3 py-1 text-sm font-bold">{getSegment(s)?.name}</li>)}
                </ul>
                <button type="button" onClick={() => { setDir(-1); setStep(1); }} className="mt-3 text-sm font-semibold underline">Change this</button>
              </div>
              <div className="rounded-2xl border-[2.5px] border-ink p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="mono-label">Registration fee</p>
                    <p className="font-display text-2xl font-bold">{fees ? `৳${fees.total}` : "Not announced yet"}</p>
                    {fees && <p className="mt-1 text-sm text-ink/70">৳{fees.base} registration{fees.charged > 0 && <> + ৳{fees.per} × {fees.charged} competition{fees.charged === 1 ? "" : "s"}</>}{fees.later.length > 0 && <>. {fees.later.map((s) => getSegment(s)?.name).join(", ")}: ৳{fees.per} only if your team is selected</>}</p>}
                  </div>
                  {!payable && <Announce>Payment details will be announced</Announce>}
                </div>
                {payable && fees && (
                  <div className="mt-5">
                    <Checkout
                      accounts={payOptions.data!.accounts}
                      amount={fees.total}
                      summary="Registration fee"
                      method={v.payMethod ?? ""}
                      txn={v.payTxn ?? ""}
                      onMethod={(x) => { setValue("payMethod", x); clearErrors("payMethod"); }}
                      onTxn={(x) => { setValue("payTxn", x); clearErrors("payTxn"); }}
                      errors={{ method: errors.payMethod?.message, txn: errors.payTxn?.message }}
                      footer={<p className="border-t border-ink/10 pt-4 text-sm text-ink/70"><strong>Want to pay later?</strong> Leave the transaction ID empty and pay from your portal. Organizers check every payment before your ticket is issued.</p>}
                    />
                  </div>
                )}
                {DEMO_MODE && <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border-2 border-dashed border-ink/50 bg-yellow/40 p-3 text-sm">
                  <input type="checkbox" {...register("simulatePayment")} className="mt-0.5 size-5 accent-blue" />
                  <span><strong>Simulate payment &amp; approval (demo)</strong><br />Instantly marks this fictional registration as paid and approved so you can see a valid ticket. No money moves, no gateway is contacted. Leave unchecked to see the pending flow.</span>
                </label>}
              </div>
              {(["terms", "privacy"] as const).map((k) => (
                <div key={k}>
                  <label className="flex items-start gap-3">
                    <input type="checkbox" {...register(k)} className="mt-1 size-5 accent-blue" aria-invalid={!!errors[k]} aria-describedby={errors[k] ? `${k}-err` : undefined} />
                    <span>{k === "terms" ? <>I agree to the <Link href="/terms" target="_blank" className="underline">terms & conditions</Link>.</> : <>I&apos;ve read the <Link href="/privacy" target="_blank" className="underline">privacy policy</Link> and agree to my data being used to organise SWE-DAY 2027.</>}</span>
                  </label>
                  <Err id={`${k}-err`} msg={errors[k]?.message} />
                </div>
              ))}
            </div>
          )}
        </motion.fieldset>
      </AnimatePresence>

      {submitError && (
        <div role="alert" className="mt-6 rounded-2xl border-[2.5px] border-ink bg-coral p-4">
          <p className="font-bold">Couldn&apos;t create your account</p>
          <p>{submitError}</p>
        </div>
      )}

      <div className="mt-10 flex items-center justify-between gap-3">
        <button type="button" onClick={() => go(-1)} disabled={step === 0 || isSubmitting} className="inline-flex h-13 items-center gap-2 rounded-full border-[2.5px] border-ink px-5 font-bold disabled:opacity-30">
          <ArrowLeft className="size-4" /> Back
        </button>
        {step < steps.length - 1 ? (
          <button type="button" onClick={() => go(1)} className="font-display inline-flex h-13 items-center gap-2 rounded-full border-[2.5px] border-ink bg-ink px-6 font-bold text-paper active:translate-y-0.5">
            Continue <ArrowRight className="size-4" />
          </button>
        ) : (
          <button type="submit" disabled={isSubmitting} aria-busy={isSubmitting} className="font-display inline-flex h-13 items-center gap-2 rounded-full border-[2.5px] border-ink bg-yellow px-6 font-bold shadow-hard-sm active:translate-x-[3px] active:translate-y-[3px] active:shadow-none disabled:opacity-60">
            {isSubmitting ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            Create my account
          </button>
        )}
      </div>
      <p className="mt-6 text-center text-sm text-ink/60">Already registered? <Link href="/login" className="font-semibold underline">Log in</Link></p>
    </form>
  );
}

function Confirmation({ done }: { done: Done }) {
  return (
    <div className="relative" role="status">
      <Confetti />
      <div className="enter-pop rounded-[2rem] border-[3px] border-ink bg-lime p-8 shadow-hard">
        <p className="mono-label flex items-center gap-2"><PartyPopper className="size-4" /> Account created{DEMO_MODE ? " · demo" : ""}</p>
        <h2 className="font-display mt-3 text-[clamp(3rem,9vw,6rem)] leading-[0.85] font-bold">YOU&apos;RE IN!</h2>
        <dl className="mt-6 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border-2 border-ink bg-paper p-4"><dt className="mono-label text-ink/60">Registration reference</dt><dd className="font-mono text-xl font-bold">{done.ref}</dd></div>
          {done.passNo && <div className="rounded-2xl border-2 border-ink bg-paper p-4"><dt className="mono-label text-ink/60">Pass number</dt><dd className="font-mono text-xl font-bold">{done.passNo}</dd></div>}
        </dl>
        <div className="mt-5 rounded-2xl border-2 border-ink bg-paper p-4 text-sm">
          {done.approved ? (
            <p><strong>Your demo ticket is valid.</strong> Payment and approval were simulated, so your e-ticket with its QR code is ready. It still carries a DEMO watermark and won&apos;t admit anyone.</p>
          ) : (
            <p><strong>Your ticket is pending.</strong> Organizers review every registration. Your QR code appears once your registration is approved and payment is verified. We&apos;ll notify you in the portal.</p>
          )}
          <p className="mt-2 text-ink/65">{done.passwordless ? "Open the activation link we emailed to set your password" : "Sign in with your email and password"} at <strong>{done.email}</strong>. Next: {DEMO_MODE ? "verify your email (demo code on the verification page)." : "confirm your email with the link we just sent."}</p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/portal/ticket" className="font-display inline-flex h-13 items-center gap-2 rounded-full border-[2.5px] border-ink bg-ink px-6 font-bold text-paper"><Ticket className="size-4" /> View my ticket</Link>
          <Link href="/portal" className="font-display inline-flex h-13 items-center gap-2 rounded-full border-[2.5px] border-ink bg-yellow px-6 font-bold shadow-hard-sm">Go to my dashboard <ArrowRight className="size-4" /></Link>
          <Link href="/verify-email" className="inline-flex h-13 items-center px-3 font-semibold underline">Verify email</Link>
        </div>
      </div>
    </div>
  );
}
