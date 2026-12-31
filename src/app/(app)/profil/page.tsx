import type { Metadata } from "next";
import Link from "next/link";
import { LiveProfileAccount } from "@/components/stories/live-catalog";
import { SettingsList } from "@/components/profile/settings-list";
import { Icon, type IconName } from "@/components/ui/icon";
import { PageHeader, Section } from "@/components/ui/section";
import { routes } from "@/config/site";
import { repositories } from "@/data";

export const metadata: Metadata = { title: "Profil" };

const shortcuts: { href: string; label: string; icon: IconName }[] = [
  { href: routes.shop, label: "Boutique", icon: "bag" },
  { href: routes.library, label: "Ma bibliothèque", icon: "bookmark" },
  { href: routes.admin, label: "Studio de création", icon: "pen" },
];

export default async function ProfilePage() {
  const stories = await repositories.stories.listStories();

  return (
    <div className="container-page max-w-4xl">
      <PageHeader eyebrow="Espace joueur" title="Profil" />

      <LiveProfileAccount stories={stories} />

      <Section title="Raccourcis" className="mt-10 md:mt-12">
        <ul className="grid gap-3 sm:grid-cols-3">
          {shortcuts.map((s) => (
            <li key={s.href}>
              <Link href={s.href} className="flex items-center gap-3 rounded-2xl border border-white/5 bg-ink-900 p-4 font-semibold transition hover:bg-ink-800">
                <Icon name={s.icon} className="size-5 text-ember-300" />
                <span className="flex-1">{s.label}</span>
                <Icon name="chevronRight" className="size-4 text-cream-400" />
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Paramètres" className="mt-10 md:mt-12">
        <SettingsList />
      </Section>
    </div>
  );
}
