import { Icon, type IconName } from "@/components/ui/icon";
import { Reveal } from "@/components/ui/motion";
import { Section } from "@/components/ui/section";

const pillars: { icon: IconName; title: string; text: string }[] = [
  { icon: "branch", title: "Chaque choix compte", text: "Vos décisions ouvrent de nouveaux chemins et mènent à des fins différentes." },
  { icon: "heart", title: "Des liens qui évoluent", text: "Les personnages se souviennent de vous. Gagnez leur confiance ou faites-vous des ennemis." },
  { icon: "hanger", title: "Votre propre style", text: "Composez vos tenues, du wax éclatant au costume de sapeur." },
];

export function HowItWorks() {
  return (
    <Section title="Vivez l'histoire de l'intérieur">
      <div className="kuba-pattern grid gap-8 rounded-3xl border border-white/5 bg-ink-900 p-6 md:grid-cols-3 md:p-10">
        {pillars.map((pillar, i) => (
          <Reveal key={pillar.title} delay={i * 0.08}>
            <span className="grid size-12 rotate-45 place-items-center rounded-xl border border-ember-400/40 bg-ink-950">
              <Icon name={pillar.icon} className="size-5 -rotate-45 text-ember-300" />
            </span>
            <h3 className="mt-6 font-display text-xl">{pillar.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-cream-300">{pillar.text}</p>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}
