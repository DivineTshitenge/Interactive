import type { Id } from "@/domain/common";
import type { ChapterScript, Consequences, Ending, Scene, StoryNarrative, StoryNode, Target } from "./types";

export function addUnique(list: Id[], id: Id): Id[] {
  return list.includes(id) ? list : [...list, id];
}

export function isPathClosed(state: Consequences, pathId: Id | undefined): boolean {
  return pathId !== undefined && state.closedPaths.includes(pathId);
}

export function isSceneAccessible(scene: Scene, state: Consequences): boolean {
  if (isPathClosed(state, scene.pathId)) return false;
  return !scene.locked || state.unlockedScenes.includes(scene.id);
}

export function getChapter(narrative: StoryNarrative, chapterId: Id): ChapterScript {
  const chapter = narrative.chapters.find((c) => c.chapterId === chapterId);
  if (!chapter) throw new Error(`Chapitre introuvable « ${chapterId} » dans l'histoire ${narrative.storyId}.`);
  return chapter;
}

export function getScene(chapter: ChapterScript, sceneId: Id): Scene {
  const scene = Object.hasOwn(chapter.scenes, sceneId) ? chapter.scenes[sceneId] : undefined;
  if (!scene) throw new Error(`Scène introuvable « ${sceneId} » dans le chapitre ${chapter.chapterId}.`);
  return scene;
}

export function getNode(scene: Scene, nodeId: Id): StoryNode {
  const node = Object.hasOwn(scene.nodes, nodeId) ? scene.nodes[nodeId] : undefined;
  if (!node) throw new Error(`Nœud introuvable « ${nodeId} » dans la scène ${scene.id}.`);
  return node;
}

export function findScene(narrative: StoryNarrative, sceneId: Id): Scene | undefined {
  return narrative.chapters.find((c) => Object.hasOwn(c.scenes, sceneId))?.scenes[sceneId];
}

export function findEnding(narrative: StoryNarrative, endingId: Id): Ending | undefined {
  return narrative.endings.find((e) => e.id === endingId);
}

export function targetSceneId(target: Target): Id | null {
  return typeof target === "object" && "sceneId" in target ? target.sceneId : null;
}
