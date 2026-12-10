"use client";

import { useState } from "react";
import Link from "next/link";
import { useFieldArray, useForm, type FieldErrors, type UseFormRegister } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Loader2, Plus, Trash2 } from "lucide-react";
import { categoryLabel, getSegment, segments } from "@/config/segments";
import { event } from "@/config/event";
import { registrationSchema, stepFields, submitRegistration, type Registration, type SubmitResult } from "@/lib/registration";
import { accentFg, accentHex, cn } from "@/lib/accent";
import { SegmentArt } from "@/components/illustrations/SegmentArt";
import { Announce } from "@/components/ui/primitives";

const steps = ["Personal", "Participation", "Details", "Review"];

function Field({ label, name, register, errors, type = "text", autoComplete, placeholder, optional }: {
  label: string; name: keyof Registration; register: UseFormRegister<Registration>; errors: FieldErrors<Registration>;
  type?: string; autoComplete?: string; placeholder?: string; optional?: boolean;
}) {
  const err = errors[name]?.message as string | undefined;
  return (
    <div>
      <label htmlFor={name} className="mono-label mb-1.5 block">{label}{optional && <span className="text-ink/50"> · optional</span>}</label>
      <input
        id={name}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-invalid={!!err}
        aria-describedby={err ? `${name}-err` : undefined}
        {...register(name)}
        className={cn("h-13 w-full rounded-2xl border-[2.5px] bg-paper px-4 text-base outline-none transition focus:-translate-y-0.5 focus:shadow-hard-sm", err ? "border-coral" : "border-ink")}
      />
      {err && <p id={`${name}-err`} className="mt-1.5 flex items-center gap-1 text-sm font-semibold text-[#B42318]"><AlertTriangle className="size-4" />{err}</p>}
    </div>
  );
}

export function RegisterFlow({ preselect }: { preselect?: string }) {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const reduce = useReducedMotion();

  const form = useForm<Registration>({
    resolver: zodResolver(registrationSchema),
    mode: "onTouched",
    defaultValues: {
      fullName: "", studentId: "", university: event.organizer.university, department: "Software Engineering", batch: "", email: "", phone: "",
      segments: preselect && getSegment(preselect) ? [preselect] : [],
      teamName: "", teamMembers: [], tshirt: "", dietary: "", accessibility: "",
      terms: false as unknown as true, privacy: false as unknown as true,
    },
  });
  const { register, formState: { errors, isSubmitting }, watch, setValue, trigger, handleSubmit, control } = form;
  const team = useFieldArray({ control, name: "teamMembers" });
  const chosen = watch("segments");
  const competitive = chosen.some((s) => getSegment(s)?.competitive);

  const go = async (d: number) => {
    if (d > 0 && !(await trigger(stepFields[step] as never))) return;
    setResult(null);
    setDir(d);
    setStep((s) => s + d);
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };

  const onSubmit = handleSubmit(async (data) => setResult(await submitRegistration(data)));

  if (result?.ok) {
    return (
      <div className="rounded-[2rem] border-[3px] border-ink bg-lime p-8 shadow-hard">
        <p className="mono-label">Registration confirmed</p>
        <h2 className="font-display mt-3 text-5xl font-bold">You&apos;re in.</h2>
        <p className="mt-4 text-lg">Reference ID: <strong className="font-mono">{result.referenceId}</strong></p>
        <p className="mt-2">Segments: {chosen.map((s) => getSegment(s)?.name).join(", ")}</p>
        <p className="mt-4">Next steps and event updates will be sent to your email.</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="relative">
      {!event.registration.endpoint && (
        <div role="note" className="mb-8 flex items-start gap-3 rounded-2xl border-[2.5px] border-dashed border-ink bg-yellow p-4">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" />
          <p><strong>Preview mode.</strong> Registration hasn&apos;t opened yet. You can try the form, but nothing you enter is submitted or stored.</p>
        </div>
      )}

      {/* Progress */}
      <ol className="mb-10 grid grid-cols-4 gap-2" aria-label="Registration progress">
        {steps.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined}>
            <div className="h-2 overflow-hidden rounded-full border-2 border-ink bg-paper">
              <motion.div className="h-full bg-blue" initial={false} animate={{ width: i <= step ? "100%" : "0%" }} transition={{ duration: 0.5 }} />
            </div>
            <p className={cn("mono-label mt-2 flex items-center gap-1", i === step ? "text-ink" : "text-ink/50")}>
              {i < step ? <Check className="size-3.5" /> : <span>0{i + 1}</span>} <span className="hidden sm:inline">{s}</span>
            </p>
          </li>
        ))}
      </ol>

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
          <legend className="font-display mb-6 text-4xl font-bold md:text-5xl">{["Who are you?", "Pick your arenas.", "A few more details.", "Review & confirm."][step]}</legend>

          {step === 0 && (
            <div className="grid gap-5 md:grid-cols-2">
              <div className="md:col-span-2"><Field label="Full name" name="fullName" autoComplete="name" register={register} errors={errors} /></div>
              <Field label="Student ID" name="studentId" register={register} errors={errors} placeholder="e.g. 0242xxxxxxx" />
              <Field label="Batch" name="batch" register={register} errors={errors} />
              <Field label="University" name="university" autoComplete="organization" register={register} errors={errors} />
              <Field label="Department" name="department" register={register} errors={errors} />
              <Field label="Email" name="email" type="email" autoComplete="email" register={register} errors={errors} />
              <Field label="Phone" name="phone" type="tel" autoComplete="tel" register={register} errors={errors} placeholder="01XXXXXXXXX" />
            </div>
          )}

          {step === 1 && (
            <>
              <p className="mb-5 text-ink/70">Choose as many as you like. Many run in parallel, so check the <Link href="/schedule" className="underline">schedule</Link>.</p>
              <div role="group" aria-label="Segments" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {segments.map((s) => {
                  const on = chosen.includes(s.slug);
                  const dark = s.accent === "navy" || s.accent2 === "navy";
                  return (
                    <label
                      key={s.slug}
                      className={cn("group relative flex cursor-pointer gap-3 rounded-2xl border-[2.5px] border-ink p-3 transition-all has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-blue", on ? "-translate-y-1 shadow-hard" : "bg-paper hover:-translate-y-0.5")}
                      style={on ? { background: dark ? accentHex.navy : accentHex[s.accent], color: dark ? accentHex.paper : accentFg[s.accent] } : undefined}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={on}
                        onChange={() => setValue("segments", on ? chosen.filter((x) => x !== s.slug) : [...chosen, s.slug], { shouldValidate: true })}
                      />
                      <span className="grid size-16 shrink-0 place-items-center rounded-xl border-2 border-ink bg-paper p-1"><SegmentArt art={s.art} className="w-full" /></span>
                      <span className="min-w-0">
                        <span className="mono-label block opacity-70">{categoryLabel(s.category)}</span>
                        <span className="font-display block font-bold leading-tight">{s.name}</span>
                        <span className="mt-1 block text-xs opacity-80">{s.details.participation ?? "Format: to be announced"}</span>
                      </span>
                      <span className={cn("absolute top-2 right-2 grid size-6 place-items-center rounded-full border-2 border-current", on && "bg-ink text-paper")}>{on && <Check className="size-3.5" />}</span>
                    </label>
                  );
                })}
              </div>
              {errors.segments && <p className="mt-3 flex items-center gap-1 text-sm font-semibold text-[#B42318]"><AlertTriangle className="size-4" />{errors.segments.message}</p>}
            </>
          )}

          {step === 2 && (
            <div className="space-y-8">
              {competitive && (
                <div className="rounded-2xl border-[2.5px] border-ink bg-ice p-5">
                  <p className="font-display text-2xl font-bold">Competing as a team?</p>
                  <p className="mt-1 text-sm text-ink/70">Optional. Team sizes and formats will be announced with each competition&apos;s rules.</p>
                  <div className="mt-4"><Field label="Team name" name="teamName" register={register} errors={errors} optional /></div>
                  <ul className="mt-4 space-y-3">
                    {team.fields.map((f, i) => (
                      <li key={f.id} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                        <div>
                          <label htmlFor={`tm-${i}-name`} className="mono-label mb-1 block">Member {i + 1} name</label>
                          <input id={`tm-${i}-name`} {...register(`teamMembers.${i}.name`)} className="h-12 w-full rounded-xl border-2 border-ink bg-paper px-3" />
                        </div>
                        <div>
                          <label htmlFor={`tm-${i}-id`} className="mono-label mb-1 block">Student ID</label>
                          <input id={`tm-${i}-id`} {...register(`teamMembers.${i}.studentId`)} className="h-12 w-full rounded-xl border-2 border-ink bg-paper px-3" />
                        </div>
                        <button type="button" onClick={() => team.remove(i)} className="grid size-12 place-items-center rounded-xl border-2 border-ink bg-paper" aria-label={`Remove member ${i + 1}`}><Trash2 className="size-4" /></button>
                        {errors.teamMembers?.[i] && <p className="col-span-3 text-sm font-semibold text-[#B42318]">{errors.teamMembers[i]?.name?.message ?? errors.teamMembers[i]?.studentId?.message}</p>}
                      </li>
                    ))}
                  </ul>
                  <button type="button" onClick={() => team.append({ name: "", studentId: "" })} className="mt-3 inline-flex items-center gap-2 rounded-full border-2 border-ink bg-paper px-4 py-2 text-sm font-bold">
                    <Plus className="size-4" /> Add team member
                  </button>
                </div>
              )}
              <div className="grid gap-5 md:grid-cols-2">
                <div>
                  <label htmlFor="tshirt" className="mono-label mb-1.5 block">T-shirt size <span className="text-ink/50">· optional</span></label>
                  <select id="tshirt" {...register("tshirt")} className="h-13 w-full rounded-2xl border-[2.5px] border-ink bg-paper px-4">
                    <option value="">Prefer not to say</option>
                    {["XS", "S", "M", "L", "XL", "XXL"].map((s) => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <Field label="Dietary preferences" name="dietary" register={register} errors={errors} optional placeholder="e.g. vegetarian, allergies" />
                <div className="md:col-span-2">
                  <label htmlFor="accessibility" className="mono-label mb-1.5 block">Accessibility requirements <span className="text-ink/50">· optional</span></label>
                  <textarea id="accessibility" rows={3} {...register("accessibility")} className="w-full rounded-2xl border-[2.5px] border-ink bg-paper p-4" placeholder="Anything that helps us make the day work for you" />
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <dl className="grid gap-3 rounded-2xl border-[2.5px] border-ink bg-paper p-5 sm:grid-cols-2">
                {(["fullName", "studentId", "university", "department", "batch", "email", "phone"] as const).map((k) => (
                  <div key={k}><dt className="mono-label text-ink/60">{k.replace(/([A-Z])/g, " $1")}</dt><dd className="font-semibold break-words">{watch(k)}</dd></div>
                ))}
              </dl>
              <div className="rounded-2xl border-[2.5px] border-ink bg-ice p-5">
                <p className="mono-label">Selected activities</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {chosen.map((s) => <li key={s} className="rounded-full border-2 border-ink bg-paper px-3 py-1 text-sm font-bold">{getSegment(s)?.name}</li>)}
                </ul>
                {watch("teamName") && <p className="mt-3 text-sm">Team: <strong>{watch("teamName")}</strong> ({team.fields.length} members listed)</p>}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-[2.5px] border-ink p-5">
                <div>
                  <p className="mono-label">Fee</p>
                  <p className="font-display text-2xl font-bold">{event.registration.fee != null ? `৳${event.registration.fee}` : "To be announced"}</p>
                </div>
                {event.registration.paymentGateway ? <p>Payment via {event.registration.paymentGateway.name}</p> : <Announce>Payment details coming soon</Announce>}
              </div>
              {(["terms", "privacy"] as const).map((k) => (
                <div key={k}>
                  <label className="flex items-start gap-3">
                    <input type="checkbox" {...register(k)} className="mt-1 size-5 accent-blue" aria-invalid={!!errors[k]} />
                    <span>{k === "terms" ? <>I agree to the <Link href="/terms" target="_blank" className="underline">terms & conditions</Link>.</> : <>I&apos;ve read the <Link href="/privacy" target="_blank" className="underline">privacy policy</Link> and agree to my data being used to organise SWE-DAY 2027.</>}</span>
                  </label>
                  {errors[k] && <p className="mt-1 ml-8 text-sm font-semibold text-[#B42318]">{errors[k]?.message}</p>}
                </div>
              ))}
            </div>
          )}
        </motion.fieldset>
      </AnimatePresence>

      {result && !result.ok && (
        <div role="alert" className={cn("mt-6 rounded-2xl border-[2.5px] border-ink p-4", result.demo ? "bg-yellow" : "bg-coral")}>
          <p className="font-bold">{result.demo ? "Preview only: not submitted" : "Something went wrong"}</p>
          <p>{result.message}</p>
        </div>
      )}

      <div className="mt-10 flex items-center justify-between gap-3">
        <button type="button" onClick={() => go(-1)} disabled={step === 0} className="inline-flex h-13 items-center gap-2 rounded-full border-[2.5px] border-ink px-5 font-bold disabled:opacity-30">
          <ArrowLeft className="size-4" /> Back
        </button>
        {step < steps.length - 1 ? (
          <button type="button" onClick={() => go(1)} className="font-display inline-flex h-13 items-center gap-2 rounded-full border-[2.5px] border-ink bg-ink px-6 font-bold text-paper active:translate-y-0.5">
            Continue <ArrowRight className="size-4" />
          </button>
        ) : (
          <button type="submit" disabled={isSubmitting} aria-busy={isSubmitting} className="font-display inline-flex h-13 items-center gap-2 rounded-full border-[2.5px] border-ink bg-yellow px-6 font-bold shadow-hard-sm active:translate-x-[3px] active:translate-y-[3px] active:shadow-none disabled:opacity-60">
            {isSubmitting ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            {event.registration.endpoint ? "Submit registration" : "Submit (preview)"}
          </button>
        )}
      </div>
    </form>
  );
}
