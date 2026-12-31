"use client";

import { Icon } from "@/components/ui/icon";
import type { Id } from "@/domain/common";
import type { ChapterScript, Ending } from "@/engine/narrative/types";
import { buildSceneGraph, graphIssueLabels, type GraphIssueKind, type SceneGraphNode } from "@/studio/graph";

const issueFill: Record<GraphIssueKind, string> = {
  "no-exit": "#f87171",
  "choice-no-next": "#f87171",
  unreachable: "#ffc00e",
  contradictory: "#a142a1",
  "no-ending": "#ffc00e",
};

function nodeFill(node: SceneGraphNode, active: boolean): string {
  if (active) return "#a142a1";
  if (node.isStart) return "#2a1640";
  if (node.issues.includes("no-exit") || node.issues.includes("choice-no-next")) return "#3a1520";
  if (node.issues.length) return "#3a2e12";
  return "#1d1726";
}

function nodeStroke(node: SceneGraphNode, active: boolean): string {
  if (active) return "#ffc00e";
  if (node.isStart) return "#a142a1";
  if (node.issues.includes("no-exit") || node.issues.includes("choice-no-next")) return "#f87171";
  if (node.issues.length) return "#ffc00e";
  return "rgba(255,255,255,0.16)";
}

function edgePath(from: SceneGraphNode, to: { x: number; y: number; width: number; height: number }): string {
  const x1 = from.x + from.width;
  const y1 = from.y + from.height / 2;
  const x2 = to.x;
  const y2 = to.y + to.height / 2;
  const mid = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`;
}

export function SceneGraph({ script, activeId, onSelect, endings }: {
  script: ChapterScript;
  activeId?: Id;
  onSelect: (sceneId: Id) => void;
  endings: readonly Pick<Ending, "id" | "title">[];
}) {
  const graph = buildSceneGraph(script, endings);
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));

  return (
    <section className="rounded-2xl border border-white/[0.07] bg-ink-900 p-3 md:p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-xl">Graphe des scènes</h2>
          <p className="mt-1 text-xs text-cream-400">Sorties, choix sans suite, scènes inaccessibles, conditions contradictoires et branches sans fin.</p>
        </div>
        {graph.issues.length > 0 && (
          <span className="rounded-full bg-sun-400/15 px-2.5 py-1 text-xs font-semibold text-sun-400">{graph.issues.length} signalement{graph.issues.length > 1 ? "s" : ""}</span>
        )}
      </div>

      <div className="overflow-x-auto">
        <svg
          role="img"
          aria-label="Graphe des scènes du chapitre"
          viewBox={`0 0 ${graph.width} ${graph.height}`}
          width={graph.width}
          height={graph.height}
          className="max-w-none"
        >
          <defs>
            <marker id="graph-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#c9bcae" />
            </marker>
            <marker id="graph-arrow-warn" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#ffc00e" />
            </marker>
            <marker id="graph-arrow-err" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#f87171" />
            </marker>
          </defs>
          {graph.edges.map((edge, i) => {
            const from = byId.get(edge.from);
            if (!from) return null;
            const dest = edge.to ? byId.get(edge.to) : { x: from.x + from.width + 48, y: from.y, width: 8, height: from.height };
            if (!dest) return null;
            const warn = edge.important || edge.toKind === "ending";
            const err = edge.toKind === "broken" || edge.issue === "choice-no-next";
            const stroke = err ? "#f87171" : warn ? "#ffc00e" : "#c9bcae";
            return (
              <g key={`${edge.from}-${edge.to ?? "x"}-${i}`}>
                <path d={edgePath(from, dest)} fill="none" stroke={stroke} strokeWidth={edge.important ? 2.4 : 1.4} strokeDasharray={err ? "5 4" : edge.toKind === "ending" ? "6 4" : undefined} markerEnd={err ? "url(#graph-arrow-err)" : warn ? "url(#graph-arrow-warn)" : "url(#graph-arrow)"} />
                {edge.toKind === "ending" && (
                  <text x={from.x + from.width + 10} y={from.y - 4} fill="#ffc00e" fontSize="10">{edge.label}</text>
                )}
              </g>
            );
          })}
          {graph.nodes.map((node) => {
            const active = node.id === activeId;
            return (
              <g key={node.id}>
                <rect x={node.x} y={node.y} width={node.width} height={node.height} rx={14} fill={nodeFill(node, active)} stroke={nodeStroke(node, active)} strokeWidth={active ? 2.5 : 1.5} />
                <text x={node.x + 14} y={node.y + 24} fill="#fbf5ec" fontSize="13" fontWeight={600}>
                  {node.title.length > 18 ? `${node.title.slice(0, 17)}…` : node.title}
                </text>
                <text x={node.x + 14} y={node.y + 42} fill="#a3978c" fontSize="10">
                  {node.isStart ? "Début" : node.issues.length ? node.issues.map((k) => graphIssueLabels[k]).join(" · ") : "Scène"}
                </text>
                <rect
                  x={node.x} y={node.y} width={node.width} height={node.height} rx={14}
                  fill="transparent" className="cursor-pointer"
                  role="button" tabIndex={0} aria-current={active || undefined}
                  aria-label={`${node.title}${node.issues.length ? ` : ${node.issues.map((k) => graphIssueLabels[k]).join(", ")}` : ""}`}
                  onClick={() => onSelect(node.id)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(node.id); } }}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {graph.issues.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1">
          {graph.issues.map((issue, i) => (
            <li key={i}>
              <button type="button" onClick={() => onSelect(issue.sceneId)} className="flex min-h-9 w-full items-start gap-2 rounded-xl px-2 py-1.5 text-left text-xs hover:bg-white/5">
                <span className="mt-1 size-2 shrink-0 rounded-full" style={{ background: issueFill[issue.kind] }} />
                <span className="min-w-0 flex-1 text-cream-300">{script.scenes[issue.sceneId]?.title || "Scène"} : {issue.message}</span>
                <Icon name="chevronRight" className="mt-0.5 size-3.5 shrink-0 text-cream-400" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-cream-400">
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-plum-400" /> Début</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-sun-400" /> Important / sans fin</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-red-400" /> Sans sortie</li>
        <li className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-plum-400" /> Conditions contradictoires</li>
      </ul>
    </section>
  );
}
