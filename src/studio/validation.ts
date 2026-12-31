import type { Id } from "@/domain/common";
import { startChapter } from "@/engine/narrative/engine";
import type { ChapterScript, StoryNarrative } from "@/engine/narrative/types";
import { validateNarrative } from "@/engine/narrative/validate";
import { buildSceneGraph } from "./graph";
import { toNarrative, type StudioChapter, type StudioStory } from "./model";
import { reachedEndings, unreachableNodes } from "./script";

export interface Issue {
  level: "error" | "warning";
  message: string;
  chapterId?: Id;
  sceneId?: Id;
  nodeId?: Id;
}

/** Rend lisibles les messages du validateur du moteur. */
function explain(raw: string, doc: StudioStory): Issue {
  const cut = raw.indexOf(" : ");
  const [, chapterId, sceneId, nodeId] = raw.slice(0, cut).split("/");
  const message = raw.slice(cut + 3);
  const index = doc.chapters.findIndex((c) => c.id === chapterId);
  const script = doc.chapters[index]?.script;
  if (!script) {
    const named = message.replace(/fin inaccessible « (.+) »/, (_, id: string) => `Aucun chemin ne mène à la fin « ${doc.rules.endings.find((e) => e.id === id)?.title ?? id} »`);
    return { level: "error", message: named.charAt(0).toUpperCase() + named.slice(1) };
  }
  const scene = sceneId ? script.scenes[sceneId] : undefined;
  const where = `Chapitre ${index + 1}${scene ? ` › ${scene.title}` : ""}`;
  return { level: "error", message: `${where} : ${message}`, chapterId, sceneId: scene?.id, nodeId };
}

function contentIssues(doc: StudioStory, narrative: StoryNarrative): Issue[] {
  const issues: Issue[] = [];
  for (const script of narrative.chapters) {
    const chapterId = script.chapterId;
    const index = doc.chapters.findIndex((c) => c.id === chapterId);
    const lost = unreachableNodes(script);
    const graphIssues = buildSceneGraph(script).issues;
    for (const scene of Object.values(script.scenes)) {
      const at = { chapterId, sceneId: scene.id };
      const where = `Chapitre ${index + 1} › ${scene.title || "Scène sans titre"}`;
      const add = (level: Issue["level"], message: string, nodeId?: Id) => issues.push({ level, message: `${where} : ${message}`, ...at, nodeId });
      if (!scene.title.trim()) add("error", "la scène doit avoir un titre.");
      const nodes = Object.values(scene.nodes);
      const missing = nodes.filter((n) => lost.has(`${scene.id}/${n.id}`));
      if (missing.length === nodes.length) add("warning", "aucun chemin ne mène à cette scène.");
      else if (missing.length) add("warning", `${missing.length} bloc(s) inaccessible(s).`, missing[0].id);
      for (const issue of graphIssues) {
        if (issue.sceneId !== scene.id) continue;
        if (issue.kind === "unreachable" || issue.kind === "choice-no-next") continue;
        add("warning", issue.message.charAt(0).toLowerCase() + issue.message.slice(1), issue.nodeId);
      }
      for (const node of nodes) {
        if (node.type === "dialogue") {
          if (!node.text.trim()) add("error", "un dialogue est vide.", node.id);
          if (node.kind !== "narration" && !node.speakerId) add("error", "choisissez le personnage qui parle.", node.id);
          if (node.variants?.some((v) => !v.text.trim())) add("error", "une variante de dialogue est vide.", node.id);
        }
        if (node.type === "choice") {
          if (!node.prompt.trim()) add("error", "un choix n'a pas de question.", node.id);
          if (node.choices.some((c) => !c.label.trim())) add("error", "une option de choix est vide.", node.id);
        }
      }
    }
  }
  return issues;
}

function narrativeIssues(doc: StudioStory, narrative: StoryNarrative): Issue[] {
  let errors: string[];
  try {
    errors = validateNarrative(narrative, doc.characters.map((c) => c.id));
  } catch {
    return [{ level: "error", message: "Le scénario est illisible." }];
  }
  const issues = [...errors.map((e) => explain(e, doc)), ...contentIssues(doc, narrative)];
  if (!errors.length) {
    for (const script of narrative.chapters) {
      try {
        startChapter(narrative, script.chapterId);
      } catch {
        issues.push({ level: "error", message: "Ce chapitre ne peut pas démarrer : vérifiez les embranchements en boucle.", chapterId: script.chapterId });
      }
    }
  }
  return issues;
}

/** Contrôles avant publication. Les erreurs bloquent la publication. */
export function checkPublication(doc: StudioStory): Issue[] {
  const issues: Issue[] = [];
  const error = (message: string) => issues.push({ level: "error", message });
  if (!doc.synopsis.trim()) error("Ajoutez un synopsis.");
  if (!doc.city.trim()) error("Indiquez la ville où se déroule l'histoire.");
  if (!doc.coverAsset) error("Choisissez une couverture.");
  if (!doc.categoryIds.length) error("Choisissez au moins une catégorie.");
  if (!doc.tagline.trim()) issues.push({ level: "warning", message: "L'accroche est vide." });

  const narrative = toNarrative(doc);
  if (doc.releaseStatus !== "upcoming" && !narrative.chapters.length) error("Rendez au moins un chapitre jouable, ou annoncez l'histoire comme « Bientôt ».");
  const gap = doc.chapters.findIndex((c) => !c.isAvailable);
  if (gap >= 0 && doc.chapters.slice(gap).some((c) => c.isAvailable)) {
    issues.push({ level: "error", message: `Le chapitre ${gap + 1} n'est pas jouable : les chapitres suivants resteraient verrouillés.`, chapterId: doc.chapters[gap].id });
  }
  for (const e of doc.rules.endings) if (!e.title.trim()) error("Chaque fin doit avoir un titre.");
  for (const s of [...doc.rules.stats, ...doc.rules.relationshipStats]) if (!s.label.trim()) error("Chaque statistique doit avoir un nom.");
  for (const v of doc.rules.variables) if (!v.label.trim()) error("Chaque variable d'histoire doit avoir un nom.");
  for (const e of doc.rules.events) if (!e.label.trim()) error("Chaque événement doit avoir un nom.");
  for (const f of doc.rules.facts) if (!f.label.trim()) error("Chaque fait doit avoir un nom.");
  if (narrative.chapters.length) issues.push(...narrativeIssues(doc, narrative));
  return issues;
}

/**
 * Scénario de prévisualisation : tous les chapitres écrits, jouables ou non.
 * Les fins encore inaccessibles sont ignorées pour pouvoir tester un travail en cours.
 */
export function previewNarrative(doc: StudioStory, chapterId?: Id | null): StoryNarrative {
  const narrative = toNarrative(doc, (c: StudioChapter) => !!c.script && (c.isAvailable || c.id === chapterId || !doc.chapters.some((o) => o.isAvailable)));
  const only = (chapters: ChapterScript[]): StoryNarrative => {
    const reached = reachedEndings(chapters);
    return { ...narrative, chapters, endings: narrative.endings.filter((e) => reached.has(e.id)) };
  };
  const full = only(narrative.chapters);
  const index = full.chapters.findIndex((c) => c.chapterId === chapterId);
  if (index < 0) return full;

  // Pour tester un chapitre, les autres chapitres inachevés sont écartés tant qu'il n'en dépend pas.
  const errors = (n: StoryNarrative) => narrativeIssues(doc, n).filter((i) => i.level === "error");
  const broken = new Set(errors(full).map((i) => i.chapterId));
  if (broken.has(full.chapters[index].chapterId)) return full;
  const stop = full.chapters.findIndex((c, i) => i > index && broken.has(c.chapterId));
  let kept = stop < 0 ? full.chapters : full.chapters.slice(0, stop);
  if (errors(only(kept)).some((i) => i.chapterId === chapterId)) kept = full.chapters;
  for (const c of kept) {
    if (!broken.has(c.chapterId)) continue;
    const fewer = kept.filter((k) => k !== c);
    if (!errors(only(fewer)).some((i) => i.chapterId === chapterId)) kept = fewer;
  }
  return only(kept);
}

/** Avec `chapterId`, seuls les problèmes de ce chapitre et les problèmes généraux bloquent l'aperçu. */
export function checkPreview(doc: StudioStory, narrative: StoryNarrative, chapterId?: Id | null): Issue[] {
  if (!narrative.chapters.length) return [{ level: "error", message: "Ajoutez au moins un chapitre avec une scène." }];
  const issues = narrativeIssues(doc, narrative);
  return chapterId ? issues.filter((i) => !i.chapterId || i.chapterId === chapterId) : issues;
}
