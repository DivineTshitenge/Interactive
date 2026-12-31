"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ChipGroup } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { storyStatusLabels } from "@/config/labels";
import { filterStories, listCities } from "@/data/story-queries";
import type { Category, StoryFilters, StoryStatus, StorySummary } from "@/domain/story";
import { pluralize } from "@/lib/format";
import { StoryCard } from "./story-card";

const initialFilters: StoryFilters = { query: "", categoryId: null, city: null, status: null, sort: "recent" };

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <label className="min-w-0 flex-1 sm:flex-none">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 w-full rounded-xl border border-white/10 bg-ink-800 px-3 text-sm text-cream-100 sm:w-44"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Catalog({ stories, categories }: { stories: StorySummary[]; categories: Category[] }) {
  const [filters, setFilters] = useState(initialFilters);
  const update = (patch: Partial<StoryFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const results = filterStories(stories, filters);
  const isFiltered = Boolean(filters.query || filters.categoryId || filters.city || filters.status);

  return (
    <div>
      <div className="flex flex-col gap-4">
        <label className="relative block">
          <span className="sr-only">Rechercher une histoire</span>
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-cream-400" />
          <input
            type="search"
            value={filters.query}
            onChange={(e) => update({ query: e.target.value })}
            placeholder="Un titre, une ville, un quartier…"
            className="h-13 w-full rounded-2xl border border-white/10 bg-ink-900 pr-4 pl-12 text-base placeholder:text-cream-400 focus:border-ember-400/60 focus:outline-none"
          />
        </label>
        <ChipGroup
          label="Catégories"
          className="-mx-5 px-5 md:mx-0 md:flex-wrap md:px-0"
          value={filters.categoryId ?? "all"}
          onChange={(v) => update({ categoryId: v === "all" ? null : v })}
          options={[{ value: "all", label: "Toutes" }, ...categories.map((c) => ({ value: c.id, label: c.label }))]}
        />
        <div className="flex flex-wrap gap-2">
          <FilterSelect
            label="Ville"
            value={filters.city ?? ""}
            onChange={(v) => update({ city: v || null })}
            options={[{ value: "", label: "Toutes les villes" }, ...listCities(stories).map((c) => ({ value: c, label: c }))]}
          />
          <FilterSelect
            label="Statut"
            value={filters.status ?? ""}
            onChange={(v) => update({ status: (v || null) as StoryStatus | null })}
            options={[{ value: "", label: "Tous les statuts" }, ...Object.entries(storyStatusLabels).map(([value, label]) => ({ value, label }))]}
          />
          <FilterSelect
            label="Trier par"
            value={filters.sort ?? "recent"}
            onChange={(v) => update({ sort: v as StoryFilters["sort"] })}
            options={[{ value: "recent", label: "Plus récentes" }, { value: "title", label: "Titre (A → Z)" }]}
          />
        </div>
      </div>

      <div className="mt-6 mb-4 flex min-h-8 items-center justify-between text-sm text-cream-400">
        <p aria-live="polite">{pluralize(results.length, "histoire")}</p>
        {isFiltered && (
          <button type="button" onClick={() => setFilters(initialFilters)} className="font-semibold text-ember-300">
            Réinitialiser
          </button>
        )}
      </div>

      {results.length === 0 ? (
        <EmptyState
          icon="search"
          title="Aucune histoire trouvée"
          description="Essayez un autre mot-clé ou retirez quelques filtres."
          action={<Button variant="secondary" onClick={() => setFilters(initialFilters)}>Effacer les filtres</Button>}
        />
      ) : (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
          <AnimatePresence mode="popLayout" initial={false}>
            {results.map((story) => (
              <motion.li key={story.id} layout initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }} transition={{ duration: 0.3 }}>
                <StoryCard story={story} categories={categories} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}
