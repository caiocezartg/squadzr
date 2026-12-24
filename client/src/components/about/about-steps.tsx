import { StepCopy, StepNumeral, type HowItWorksStep } from '@/components/landing/how-it-works-step'

/**
 * The three steps from sign-in to a full team, as numbered cards with the landing's numerals and
 * copy styles: one column below 768px, three from there.
 */
export function AboutSteps({ steps }: { readonly steps: readonly HowItWorksStep[] }) {
  return (
    <ol className="bg-line grid gap-px md:grid-cols-3">
      {steps.map((step, index) => (
        <li key={step.title} className="bg-panel flex flex-col gap-6 p-5 sm:p-6">
          <StepNumeral index={index} lit={false} className="text-[56px]" />
          <StepCopy step={step} />
        </li>
      ))}
    </ol>
  )
}
