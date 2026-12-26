import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import ForceGraph2D, {
  type ForceGraphMethods,
  type LinkObject,
  type NodeObject,
} from "react-force-graph-2d";
import {
  Search,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Sparkles,
  Bug,
  FileCode,
  MessageSquare,
  X,
} from "lucide-react";

interface GraphNode {
  id: string;
  group: number;
  val: number;
  type: string;
  x?: number;
  y?: number;
}

interface GraphLink {
  source: string | GraphNode;
  target: string | GraphNode;
}

interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

interface DependencyGraphProps {
  data: GraphData;
  onNodeAction?: (nodeId: string, action: "explain" | "fix" | "chat") => void;
  onOpenFile?: (nodeId: string) => void;
}

function findPrimaryEntryId(nodes: GraphNode[], links: GraphLink[]): string | null {
  if (!nodes.length) return null;

  const preferredExact = [
    "src/App.tsx",
    "src/App.ts",
    "src/main.tsx",
    "src/main.ts",
    "src/index.tsx",
    "src/index.ts",
    "src/index.js",
    "app/page.tsx",
    "main.py",
    "app.py",
    "main.go",
    "index.ts",
    "index.js",
  ];
  for (const target of preferredExact) {
    const found = nodes.find((n) => n.id.toLowerCase() === target.toLowerCase());
    if (found) return found.id;
  }

  const degree = new Map<string, number>();
  links.forEach((l) => {
    const s = typeof l.source === "object" ? l.source.id : l.source;
    const t = typeof l.target === "object" ? l.target.id : l.target;
    degree.set(s, (degree.get(s) || 0) + 1);
    degree.set(t, (degree.get(t) || 0) + 1);
  });

  const sorted = [...nodes].sort((a, b) => {
    const aEntry = /\/(app|main|index)\.[^/]+$/i.test(`/${a.id}`) ? 100 : 0;
    const bEntry = /\/(app|main|index)\.[^/]+$/i.test(`/${b.id}`) ? 100 : 0;
    return bEntry + (degree.get(b.id) || 0) - (aEntry + (degree.get(a.id) || 0));
  });

  return sorted[0]?.id ?? null;
}

function getNodeRole(node: GraphNode, primaryEntryId: string | null): { label: string; color: string } {
  if (primaryEntryId && node.id === primaryEntryId) {
    return { label: "Main Entry", color: "#ef4444" };
  }

  const lower = node.id.toLowerCase();
  const ext = lower.includes(".") ? lower.split(".").pop() || "" : "";

  if (ext === "tsx" || ext === "jsx") return { label: "React", color: "#3b82f6" };
  if (ext === "ts" || ext === "mts" || ext === "cts") return { label: "TypeScript", color: "#0284c7" };
  if (ext === "js" || ext === "mjs" || ext === "cjs") return { label: "JavaScript", color: "#eab308" };
  if (ext === "py") return { label: "Python", color: "#10b981" };
  if (ext === "go") return { label: "Go", color: "#06b6d4" };
  if (ext === "rs") return { label: "Rust", color: "#ea580c" };
  if (ext === "css" || ext === "scss" || ext === "less") return { label: "Style", color: "#ec4899" };
  if (ext === "html") return { label: "HTML", color: "#f97316" };
  if (ext === "md" || ext === "mdx" || ext === "txt") return { label: "Docs", color: "#64748b" };
  if (
    ext === "json" ||
    ext === "yml" ||
    ext === "yaml" ||
    ext === "toml" ||
    ext === "xml" ||
    ext === "ini" ||
    lower.includes(".config.")
  ) {
    return { label: "Config", color: "#f59e0b" };
  }

  return { label: ext ? ext.toUpperCase() : "File", color: "#71717a" };
}

export const DependencyGraph = ({
  data,
  onNodeAction,
  onOpenFile,
}: DependencyGraphProps) => {
  const graphRef = useRef<ForceGraphMethods<NodeObject<GraphNode>, LinkObject<GraphNode, GraphLink>> | undefined>(undefined);
  const containerRef = useRef<HTMLDivElement>(null);
  const hasFittedRef = useRef(false);

  const [dimensions, setDimensions] = useState({ w: 800, h: 600 });
  const [isDark, setIsDark] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [hoverNode, setHoverNode] = useState<GraphNode | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);

  useEffect(() => {
    const syncTheme = () => setIsDark(document.documentElement.classList.contains("dark"));
    syncTheme();

    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });

    const updateDimensions = () => {
      if (containerRef.current) {
        setDimensions({
          w: containerRef.current.clientWidth,
          h: containerRef.current.clientHeight,
        });
      }
    };

    const resizeObserver = new ResizeObserver(updateDimensions);
    if (containerRef.current) resizeObserver.observe(containerRef.current);
    window.addEventListener("resize", updateDimensions);
    setTimeout(updateDimensions, 80);

    return () => {
      observer.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("resize", updateDimensions);
    };
  }, []);

  useEffect(() => {
    hasFittedRef.current = false;
    setSelectedNode(null);
    setHoverNode(null);
    setSearchQuery("");
  }, [data]);

  const primaryEntryId = useMemo(
    () => findPrimaryEntryId(data.nodes, data.links),
    [data.nodes, data.links]
  );

  // Clone nodes & links without inventing synthetic edges
  const normalizedData = useMemo(() => {
    if (!data.nodes.length) return data;
    const clonedNodes = data.nodes.map((n) => ({ ...n }));
    const clonedLinks: GraphLink[] = data.links.map((l) => ({
      source: typeof l.source === "object" ? l.source.id : l.source,
      target: typeof l.target === "object" ? l.target.id : l.target,
    }));

    return {
      nodes: clonedNodes,
      links: clonedLinks,
    };
  }, [data]);

  useEffect(() => {
    if (!graphRef.current) return;
    graphRef.current.d3Force("charge")?.strength(-95);
    graphRef.current.d3Force("link")?.distance(42);
  }, [normalizedData]);

  const searchLower = searchQuery.trim().toLowerCase();
  const focusNode = selectedNode || hoverNode;

  const neighborIds = useMemo(() => {
    const set = new Set<string>();
    if (!focusNode) return set;
    set.add(focusNode.id);
    data.links.forEach((l) => {
      const src = typeof l.source === "object" ? l.source.id : l.source;
      const tgt = typeof l.target === "object" ? l.target.id : l.target;
      if (src === focusNode.id) set.add(tgt);
      if (tgt === focusNode.id) set.add(src);
    });
    return set;
  }, [focusNode, data.links]);

  const zoomToNode = useCallback((node: GraphNode) => {
    setSelectedNode(node);
    if (graphRef.current && typeof node.x === "number" && typeof node.y === "number") {
      // Offset Y slightly downward so the selected node sits cleanly above the bottom action box
      graphRef.current.centerAt(node.x, node.y + 18, 450);
      graphRef.current.zoom(2.4, 450);
    }
  }, []);

  useEffect(() => {
    if (!selectedNode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedNode(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedNode]);

  const handleNodeClick = useCallback(
    (node: NodeObject<GraphNode>) => {
      zoomToNode(node);
    },
    [zoomToNode]
  );

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && searchLower) {
      const match = data.nodes.find((n) => n.id.toLowerCase().includes(searchLower));
      if (match) zoomToNode(match);
    } else if (e.key === "Escape") {
      setSearchQuery("");
      e.currentTarget.blur();
    }
  };

  const handleZoomIn = () => {
    if (!graphRef.current) return;
    graphRef.current.zoom(Math.min(graphRef.current.zoom() * 1.35, 6), 250);
  };

  const handleZoomOut = () => {
    if (!graphRef.current) return;
    graphRef.current.zoom(Math.max(graphRef.current.zoom() * 0.75, 0.4), 250);
  };

  const handleFit = () => {
    setSelectedNode(null);
    setHoverNode(null);
    graphRef.current?.zoomToFit(400, 48);
  };

  const paintNode = useCallback(
    (node: NodeObject<GraphNode>, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const nx = node.x ?? 0;
      const ny = node.y ?? 0;
      const role = getNodeRole(node, primaryEntryId);
      const isEntry = node.id === primaryEntryId;
      const color = role.color;
      const isSelected = selectedNode?.id === node.id;
      const isHovered = hoverNode?.id === node.id;
      const matchesSearch = !searchLower || node.id.toLowerCase().includes(searchLower);
      const isRelated = (!focusNode || neighborIds.has(node.id)) && matchesSearch;
      const radius = (isEntry ? 8 : 6) / Math.max(Math.sqrt(globalScale), 0.85);

      ctx.save();
      ctx.globalAlpha = isRelated ? 1 : 0.16;

      if (isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(nx, ny, radius + 4 / globalScale, 0, 2 * Math.PI, false);
        ctx.fillStyle = isDark ? "rgba(255,255,255,0.18)" : "rgba(24,24,27,0.12)";
        ctx.fill();
      }

      if (isEntry) {
        ctx.beginPath();
        ctx.arc(nx, ny, radius + 3 / globalScale, 0, 2 * Math.PI, false);
        ctx.strokeStyle = "rgba(239, 68, 68, 0.45)";
        ctx.lineWidth = 1.5 / globalScale;
        ctx.stroke();

        const d = radius * 1.15;
        ctx.beginPath();
        ctx.moveTo(nx, ny - d);
        ctx.lineTo(nx + d, ny);
        ctx.lineTo(nx, ny + d);
        ctx.lineTo(nx - d, ny);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(nx, ny, radius * 0.3, 0, 2 * Math.PI, false);
        ctx.fillStyle = isDark ? "#18181b" : "#fcfcfd";
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(nx, ny, radius, 0, 2 * Math.PI, false);
        ctx.fillStyle = color;
        ctx.fill();
      }

      ctx.restore();
    },
    [isDark, selectedNode, hoverNode, focusNode, neighborIds, searchLower, primaryEntryId]
  );

  return (
    <div
      ref={containerRef}
      className="w-full h-full relative bg-[#f5f5f7] dark:bg-[#18181b] overflow-hidden select-none"
    >
      {/* Minimal Top Bar */}
      <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 px-2.5 min-h-[44px] md:min-h-0 py-1.5 rounded-xl bg-[#fcfcfd]/90 dark:bg-[#212124]/90 backdrop-blur-md border border-zinc-900/[0.08] dark:border-white/[0.08] shadow-sm w-36 sm:w-52 min-w-0">
          <Search size={13} className="text-zinc-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Find file..."
            aria-label="Find file in code map"
            className="w-full bg-transparent text-xs text-zinc-900 dark:text-[#ececf1] placeholder:text-zinc-400 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="p-0.5 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70"
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-0.5 p-1 rounded-xl bg-[#fcfcfd]/90 dark:bg-[#212124]/90 backdrop-blur-md border border-zinc-900/[0.08] dark:border-white/[0.08] shadow-sm shrink-0">
          <button
            type="button"
            onClick={handleZoomIn}
            title="Zoom in"
            aria-label="Zoom in"
            className="w-10 h-10 md:w-auto md:h-auto md:p-1.5 flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 transition-colors"
          >
            <ZoomIn size={15} className="md:w-3.5 md:h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            title="Zoom out"
            aria-label="Zoom out"
            className="w-10 h-10 md:w-auto md:h-auto md:p-1.5 flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 transition-colors"
          >
            <ZoomOut size={15} className="md:w-3.5 md:h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFit}
            title="Fit map"
            aria-label="Fit map to view"
            className="w-10 h-10 md:w-auto md:h-auto md:p-1.5 flex items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 transition-colors"
          >
            <Maximize2 size={14} className="md:w-[13px] md:h-[13px]" />
          </button>
        </div>
      </div>

      {/* Crisp Structured File Label (Shown Only on Hover) */}
      {hoverNode && hoverPos && (() => {
        const role = getNodeRole(hoverNode, primaryEntryId);
        const parts = hoverNode.id.split("/");
        const fileName = parts.pop() || hoverNode.id;
        const folderPath = parts.join("/");
        const clampedX = Math.max(12, Math.min(hoverPos.x + 14, dimensions.w - 220));
        const clampedY = Math.max(56, Math.min(hoverPos.y - 18, dimensions.h - 70));

        return (
          <div
            style={{ left: clampedX, top: clampedY }}
            className="absolute z-30 pointer-events-none max-w-[210px] rounded-xl bg-[#fcfcfd]/95 dark:bg-[#212124]/95 backdrop-blur-md border border-zinc-900/[0.09] dark:border-white/[0.09] shadow-lg px-2.5 py-1.5"
          >
            <div className="flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: role.color }}
              />
              <span className="text-xs font-semibold font-mono text-zinc-900 dark:text-[#ececf1] truncate">
                {fileName}
              </span>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#ededf0] dark:bg-[#2a2a2e] text-zinc-500 dark:text-zinc-400 font-medium shrink-0 ml-auto">
                {role.label}
              </span>
            </div>
            {folderPath && (
              <div className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500 truncate mt-0.5 pl-3.5">
                {folderPath}/
              </div>
            )}
          </div>
        );
      })()}

      {/* Notice when no resolvable imports exist */}
      {data.nodes.length > 0 && data.links.length === 0 && !selectedNode && (
        <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 rounded-xl bg-[#fcfcfd]/95 dark:bg-[#212124]/95 backdrop-blur-md border border-zinc-900/[0.08] dark:border-white/[0.08] shadow-md text-xs text-zinc-600 dark:text-zinc-300 text-center max-w-[90%]">
          No resolvable local imports detected in scanned files.
        </div>
      )}

      {/* Structured Node Info & Action Box (Opens on Node Click) */}
      {selectedNode && (() => {
        const role = getNodeRole(selectedNode, primaryEntryId);
        const parts = selectedNode.id.split("/");
        const fileName = parts.pop() || selectedNode.id;
        const folderPath = parts.join("/");
        const importedBy = data.links.filter(
          (l) => (typeof l.target === "object" ? l.target.id : l.target) === selectedNode.id
        ).length;
        const importsCount = data.links.filter(
          (l) => (typeof l.source === "object" ? l.source.id : l.source) === selectedNode.id
        ).length;
        const totalLinks = importedBy + importsCount;

        return (
          <div
            role="region"
            aria-label={`Selected file: ${fileName}`}
            className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-20 w-[calc(100%-1.5rem)] max-w-[440px] rounded-2xl bg-[#fcfcfd]/95 dark:bg-[#212124]/95 backdrop-blur-xl border border-zinc-900/[0.09] dark:border-white/[0.09] shadow-xl p-3.5 space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: role.color }}
                    aria-hidden="true"
                  />
                  <span
                    title={selectedNode.id}
                    className="text-[13px] font-semibold font-mono text-zinc-900 dark:text-[#ececf1] truncate"
                  >
                    {fileName}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[#ededf0] dark:bg-[#2a2a2e] text-zinc-600 dark:text-zinc-300 font-medium shrink-0">
                    {role.label}
                  </span>
                </div>

                {folderPath && (
                  <div className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 truncate pl-4">
                    {folderPath}/
                  </div>
                )}

                <div className="flex items-center gap-2 pl-4 pt-0.5">
                  {totalLinks === 0 ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-zinc-900/[0.04] dark:bg-white/[0.05] text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                      No resolvable imports
                    </span>
                  ) : (
                    <>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-zinc-900/[0.04] dark:bg-white/[0.05] text-[11px] font-mono text-zinc-600 dark:text-zinc-300">
                        {totalLinks} {totalLinks === 1 ? "link" : "links"}
                      </span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-zinc-900/[0.04] dark:bg-white/[0.05] text-[11px] font-mono text-zinc-600 dark:text-zinc-300">
                        {importsCount} {importsCount === 1 ? "import" : "imports"}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedNode(null)}
                aria-label="Close file details"
                title="Close (Esc)"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-900/[0.05] dark:hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 shrink-0 transition-colors"
              >
                <X size={14} />
              </button>
            </div>

            <div
              className={`grid gap-1.5 pt-2.5 border-t border-zinc-900/[0.06] dark:border-white/[0.06] ${
                onOpenFile ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"
              }`}
            >
              <button
                type="button"
                onClick={() => onNodeAction?.(selectedNode.id, "explain")}
                className="inline-flex items-center justify-center gap-1.5 h-11 md:h-8 px-2.5 rounded-lg text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 transition-colors"
              >
                <Sparkles size={12} />
                Explain
              </button>
              <button
                type="button"
                onClick={() => onNodeAction?.(selectedNode.id, "fix")}
                className="inline-flex items-center justify-center gap-1.5 h-11 md:h-8 px-2.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-900/[0.04] dark:bg-white/[0.05] hover:bg-zinc-900/[0.08] dark:hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 transition-colors"
              >
                <Bug size={12} />
                Audit
              </button>
              <button
                type="button"
                onClick={() => onNodeAction?.(selectedNode.id, "chat")}
                className="inline-flex items-center justify-center gap-1.5 h-11 md:h-8 px-2.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-900/[0.04] dark:bg-white/[0.05] hover:bg-zinc-900/[0.08] dark:hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 transition-colors"
              >
                <MessageSquare size={12} />
                Chat
              </button>
              {onOpenFile && (
                <button
                  type="button"
                  onClick={() => onOpenFile(selectedNode.id)}
                  className="inline-flex items-center justify-center gap-1.5 h-11 md:h-8 px-2.5 rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-200 bg-zinc-900/[0.04] dark:bg-white/[0.05] hover:bg-zinc-900/[0.08] dark:hover:bg-white/[0.1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 transition-colors"
                >
                  <FileCode size={12} />
                  Open
                </button>
              )}
            </div>
          </div>
        );
      })()}

      <ForceGraph2D
        ref={graphRef}
        width={dimensions.w}
        height={dimensions.h}
        graphData={normalizedData}
        backgroundColor="rgba(0,0,0,0)"
        nodeColor={() => "rgba(0,0,0,0)"}
        nodeCanvasObjectMode={() => "after"}
        nodeCanvasObject={paintNode}
        nodePointerAreaPaint={(node: NodeObject<GraphNode>, color, ctx) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(node.x ?? 0, node.y ?? 0, 12, 0, 2 * Math.PI, false);
          ctx.fill();
        }}
        linkColor={(link: LinkObject<GraphNode, GraphLink>) => {
          const src = typeof link.source === "object" ? link.source.id : link.source;
          const tgt = typeof link.target === "object" ? link.target.id : link.target;
          const activeLink = !focusNode || (neighborIds.has(src) && neighborIds.has(tgt));
          if (!activeLink) {
            return isDark ? "rgba(255,255,255,0.04)" : "rgba(24,24,27,0.04)";
          }
          return isDark ? "rgba(255,255,255,0.22)" : "rgba(24,24,27,0.18)";
        }}
        linkWidth={(link: LinkObject<GraphNode, GraphLink>) => {
          const src = typeof link.source === "object" ? link.source.id : link.source;
          const tgt = typeof link.target === "object" ? link.target.id : link.target;
          return focusNode && (src === focusNode.id || tgt === focusNode.id) ? 1.8 : 1;
        }}
        onNodeHover={(node: NodeObject<GraphNode> | null) => {
          setHoverNode(node || null);
          if (node && graphRef.current && typeof node.x === "number" && typeof node.y === "number") {
            const coords = graphRef.current.graph2ScreenCoords(node.x, node.y);
            setHoverPos({ x: coords.x, y: coords.y });
          } else {
            setHoverPos(null);
          }
          if (containerRef.current) {
            containerRef.current.style.cursor = node ? "pointer" : "grab";
          }
        }}
        onNodeClick={handleNodeClick}
        onBackgroundClick={() => setSelectedNode(null)}
        cooldownTicks={90}
        onEngineStop={() => {
          if (!hasFittedRef.current && graphRef.current) {
            hasFittedRef.current = true;
            graphRef.current.zoomToFit(350, 64);
          }
        }}
        d3AlphaDecay={0.05}
        d3VelocityDecay={0.35}
      />
    </div>
  );
};
