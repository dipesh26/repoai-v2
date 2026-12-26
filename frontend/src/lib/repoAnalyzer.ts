import type { OnProgressCallback, ProgressError, ProgressEvent } from "@/services/types";
import { createProgressReporter } from "@/services/progress";
import { getAISettings } from "@/lib/aiClient";

export interface RepoFile {
  path: string;
  name: string;
  size: number;
  type: "blob" | "tree";
  language?: string;
  content?: string;
}

export interface GraphNode {
  id: string;
  group: number;
  val: number;
  type: string;
}

export interface GraphLink {
  source: string;
  target: string;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

export interface TechDebtAffectedFile {
  path: string;
  size?: number;
  line?: number;
  detail?: string;
}

export interface TechDebtItem {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  description: string;
  file?: string;
  affectedFiles?: TechDebtAffectedFile[];
  resolved?: boolean;
}

export interface RepoDependency {
  name: string;
  version?: string;
  source: string;
}

export interface RuntimeRequirement {
  name: string;
  version?: string;
  packageManager?: string;
  downloadUrl?: string;
  checkCommand?: string;
  source: string;
  verified: boolean;
}

export interface EnvVarDetail {
  name: string;
  meaning: string;
  source: string;
}

export interface SetupOtherNeed {
  kind: "docker" | "database" | "migration" | "seed" | "build";
  title: string;
  description: string;
  command?: string;
  windowsCommand?: string;
  macCommand?: string;
  expectedResult: string;
  source: string;
  verified: boolean;
}

export interface CommonProblemItem {
  issue: string;
  solution: string;
  source: string;
}

export interface RepoSetupInfo {
  isStaticSite: boolean;
  runtimes: RuntimeRequirement[];
  installCommands: string[];
  installSource?: string;
  installVerified: boolean;
  envTemplateFile?: string;
  envVarDetails: EnvVarDetail[];
  otherNeeds: SetupOtherNeed[];
  runCommand?: string;
  runSource?: string;
  runVerified: boolean;
  runPortUrl?: string;
  runPortSource?: string;
  testCommand?: string;
  testSource?: string;
  testVerified: boolean;
  commonProblems: CommonProblemItem[];
}

export interface LanguageShare {
  language: string;
  share: number;
  bytes: number;
  files: number;
}

export interface FolderSummary {
  name: string;
  fileCount: number;
}

export interface StartHereItem {
  path: string;
  reason: string;
}

export interface MainPackageItem {
  name: string;
  importCount: number;
  usedIn: string[];
  manifest: string;
}

export interface AnalyzedRepo {
  id: string;
  name: string;
  fullName: string;
  owner: string;
  source: "github" | "local";
  url?: string;
  description: string;
  stars?: number;
  forks?: number;
  language: string;
  mainLanguage: string;
  license?: string;
  defaultBranch?: string;
  commitSha?: string;
  commitShortSha?: string;
  hasReadme: boolean;
  totalFiles: number;
  treeTruncated?: boolean;
  languages: Record<string, number>;
  languageBreakdown: LanguageShare[];
  dependencies: RepoDependency[];
  topFolders: FolderSummary[];
  extraFolderCount: number;
  startHere: StartHereItem[];
  mainPackages: MainPackageItem[];
  files: RepoFile[];
  graphData: GraphData;
  artifacts: {
    summarize: string;
    readme: string;
    setup: string;
    techdebt: string;
  };
  techDebtItems: TechDebtItem[];
  techDebtChecks?: string[];
  packageJson?: Record<string, unknown>;
  setupInfo?: RepoSetupInfo;
  analyzedAt: string;
  analysisSteps?: ProgressEvent[];
  analysisDurationMs?: number;
}

export const SAMPLE_REPOS = [
  { label: "facebook/react", url: "https://github.com/facebook/react", tag: "UI Library" },
  { label: "shadcn-ui/ui", url: "https://github.com/shadcn-ui/ui", tag: "Components" },
  { label: "tailwindlabs/tailwindcss", url: "https://github.com/tailwindlabs/tailwindcss", tag: "CSS Engine" },
];

const LOCKFILES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "poetry.lock",
  "cargo.lock",
  "go.sum",
  "composer.lock",
  "gemfile.lock",
]);

const NON_SOURCE_EXTS = new Set([
  "md",
  "mdx",
  "txt",
  "json",
  "jsonc",
  "yml",
  "yaml",
  "toml",
  "xml",
  "ini",
  "env",
  "lock",
  "svg",
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "ico",
  "woff",
  "woff2",
  "ttf",
  "eot",
  "map",
]);

function inferSourceLanguage(path: string): string | null {
  const lower = path.toLowerCase();
  const base = lower.split("/").pop() || lower;
  if (
    LOCKFILES.has(base) ||
    lower.includes("node_modules/") ||
    lower.includes(".git/") ||
    lower.startsWith("dist/") ||
    lower.startsWith("build/") ||
    lower.includes(".min.js") ||
    lower.includes(".min.css") ||
    lower.endsWith(".d.ts")
  ) {
    return null;
  }
  const ext = base.includes(".") ? base.split(".").pop() || "" : "";
  if (NON_SOURCE_EXTS.has(ext)) return null;

  const map: Record<string, string> = {
    ts: "TypeScript",
    tsx: "TypeScript",
    mts: "TypeScript",
    cts: "TypeScript",
    js: "JavaScript",
    jsx: "JavaScript",
    mjs: "JavaScript",
    cjs: "JavaScript",
    py: "Python",
    rs: "Rust",
    go: "Go",
    java: "Java",
    kt: "Kotlin",
    kts: "Kotlin",
    cs: "C#",
    cpp: "C++",
    cc: "C++",
    c: "C",
    h: "C/C++",
    rb: "Ruby",
    php: "PHP",
    swift: "Swift",
    css: "CSS",
    scss: "SCSS",
    less: "CSS",
    html: "HTML",
    vue: "Vue",
    svelte: "Svelte",
    sh: "Shell",
    bash: "Shell",
    sql: "SQL",
  };
  return map[ext] || null;
}

function inferDisplayLanguage(path: string): string {
  const src = inferSourceLanguage(path);
  if (src) return src;
  const ext = path.split(".").pop()?.toLowerCase() || "";
  if (ext === "md" || ext === "mdx") return "Markdown";
  if (ext === "json" || ext === "yml" || ext === "yaml" || ext === "toml" || ext === "xml") return "Config";
  return "Other";
}

function computeLanguageBreakdown(files: RepoFile[]): {
  breakdown: LanguageShare[];
  mainLanguage: string;
} {
  const totals: Record<string, { bytes: number; files: number }> = {};

  for (const f of files) {
    if (f.type !== "blob") continue;
    const lang = inferSourceLanguage(f.path);
    if (!lang) continue;
    if (!totals[lang]) totals[lang] = { bytes: 0, files: 0 };
    totals[lang].bytes += Math.max(f.size || 0, 100);
    totals[lang].files += 1;
  }

  const entries = Object.entries(totals).sort((a, b) => b[1].bytes - a[1].bytes);
  if (entries.length === 0) {
    return { breakdown: [], mainLanguage: "Unknown" };
  }

  const mainLanguage = entries[0][0];
  const totalBytes = entries.reduce((sum, [, v]) => sum + v.bytes, 0);

  // Keep top 5 languages >= 3%, group the rest into "Other"
  const kept: { language: string; bytes: number; files: number }[] = [];
  let otherBytes = 0;
  let otherFiles = 0;

  entries.forEach(([language, data], idx) => {
    const pct = (data.bytes / totalBytes) * 100;
    if (idx < 5 && pct >= 3) {
      kept.push({ language, bytes: data.bytes, files: data.files });
    } else {
      otherBytes += data.bytes;
      otherFiles += data.files;
    }
  });

  if (otherBytes > 0) {
    kept.push({ language: "Other", bytes: otherBytes, files: otherFiles });
  }

  // Largest-remainder rounding so shares sum to exactly 100
  const rawShares = kept.map((item) => (item.bytes / totalBytes) * 100);
  const floored = rawShares.map((s) => Math.floor(s));
  const remainder = 100 - floored.reduce((a, b) => a + b, 0);

  const remainders = rawShares
    .map((s, i) => ({ i, frac: s - floored[i] }))
    .sort((a, b) => b.frac - a.frac);

  for (let k = 0; k < remainder; k++) {
    floored[remainders[k % remainders.length].i] += 1;
  }

  const breakdown: LanguageShare[] = kept.map((item, i) => ({
    language: item.language,
    share: floored[i],
    bytes: item.bytes,
    files: item.files,
  }));

  return { breakdown, mainLanguage };
}

function computeTopFolders(files: RepoFile[]): {
  topFolders: FolderSummary[];
  extraFolderCount: number;
} {
  const counts: Record<string, number> = {};
  for (const f of files) {
    if (f.type !== "blob") continue;
    const parts = f.path.split("/");
    const folder = parts.length > 1 ? parts[0] : "(root)";
    counts[folder] = (counts[folder] || 0) + 1;
  }

  const sorted = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([name, fileCount]) => ({ name, fileCount }));

  const limit = 8;
  return {
    topFolders: sorted.slice(0, limit),
    extraFolderCount: Math.max(0, sorted.length - limit),
  };
}

function parseManifestDependencies(manifests: Record<string, string>): {
  dependencies: RepoDependency[];
  packageJson?: Record<string, unknown>;
} {
  const deps: RepoDependency[] = [];
  const seen = new Set<string>();
  let packageJson: Record<string, unknown> | undefined;

  const pushDep = (name: string, source: string, version?: string) => {
    const clean = name.trim();
    if (!clean || seen.has(`${source}:${clean}`)) return;
    seen.add(`${source}:${clean}`);
    const cleanVer = version?.trim();
    deps.push({ name: clean, version: cleanVer || undefined, source });
  };

  if (manifests["package.json"]) {
    try {
      const pkg = JSON.parse(manifests["package.json"]);
      packageJson = pkg;
      Object.entries(pkg.dependencies || {}).forEach(([d, v]) =>
        pushDep(d, "package.json", typeof v === "string" ? v : undefined)
      );
      Object.entries(pkg.devDependencies || {}).forEach(([d, v]) =>
        pushDep(d, "package.json", typeof v === "string" ? v : undefined)
      );
    } catch {
      // ignore invalid JSON
    }
  }

  if (manifests["requirements.txt"]) {
    manifests["requirements.txt"].split("\n").forEach((line) => {
      const clean = line.split("#")[0].split(";")[0].trim();
      if (!clean || clean.startsWith("-")) return;
      const m = clean.match(/^([A-Za-z0-9._-]+)(?:\[[^\]]+\])?\s*([=<>!~]+.+)?$/);
      if (m) pushDep(m[1], "requirements.txt", m[2]);
    });
  }

  if (manifests["pyproject.toml"]) {
    const text = manifests["pyproject.toml"];
    const depsBlock = text.match(/dependencies\s*=\s*\[([\s\S]*?)\]/);
    if (depsBlock) {
      const matches = depsBlock[1].matchAll(/["']([A-Za-z0-9._-]+)(?:\[[^\]]+\])?\s*([^"']*)["']/g);
      for (const m of matches) {
        const ver = m[2]?.split(";")[0]?.trim();
        pushDep(m[1], "pyproject.toml", ver);
      }
    }
  }

  if (manifests["go.mod"]) {
    const lines = manifests["go.mod"].split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (
        trimmed &&
        !trimmed.startsWith("module ") &&
        !trimmed.startsWith("go ") &&
        !trimmed.startsWith("require") &&
        !trimmed.startsWith(")") &&
        !trimmed.startsWith("//") &&
        trimmed.includes("/")
      ) {
        const parts = trimmed.split(/\s+/);
        if (parts[0]) pushDep(parts[0], "go.mod", parts[1]);
      }
    }
  }

  if (manifests["pom.xml"]) {
    const matches = manifests["pom.xml"].matchAll(
      /<dependency>([\s\S]*?)<\/dependency>/g
    );
    for (const m of matches) {
      const block = m[1];
      const artifact = block.match(/<artifactId>([^<]+)<\/artifactId>/)?.[1];
      const version = block.match(/<version>([^<]+)<\/version>/)?.[1];
      if (artifact) pushDep(artifact, "pom.xml", version);
    }
  }

  return { dependencies: deps, packageJson };
}

function extractSetupInfo(
  files: RepoFile[],
  dependencies: RepoDependency[],
  manifests: Record<string, string>,
  fileContents: Record<string, string>,
  mainLanguage: string,
  packageJson?: Record<string, unknown>,
  readmeText?: string
): RepoSetupInfo {
  const hasPkgJson = Boolean(manifests["package.json"] || files.some((f) => f.path.toLowerCase() === "package.json"));
  const hasPnpmLock = files.some((f) => f.path.toLowerCase() === "pnpm-lock.yaml");
  const hasYarnLock = files.some((f) => f.path.toLowerCase() === "yarn.lock");
  const hasRequirements = Boolean(manifests["requirements.txt"] || files.some((f) => f.path.toLowerCase() === "requirements.txt"));
  const hasPyproject = Boolean(manifests["pyproject.toml"] || files.some((f) => f.path.toLowerCase() === "pyproject.toml"));
  const hasGoMod = Boolean(manifests["go.mod"] || files.some((f) => f.path.toLowerCase() === "go.mod"));
  const hasPom = Boolean(manifests["pom.xml"] || files.some((f) => f.path.toLowerCase() === "pom.xml"));
  const hasDockerfile = Boolean(manifests["Dockerfile"] || files.some((f) => f.path.toLowerCase() === "dockerfile"));
  const composeFile = files.find((f) => /^(docker-)?compose\.(yml|yaml)$/i.test(f.path));
  const hasMakefile = Boolean(manifests["Makefile"] || files.some((f) => f.path.toLowerCase() === "makefile"));
  const hasIndexHtml = files.some((f) => f.path.toLowerCase() === "index.html");

  const isStaticSite =
    !hasPkgJson &&
    !hasRequirements &&
    !hasPyproject &&
    !hasGoMod &&
    !hasPom &&
    !hasDockerfile &&
    !composeFile &&
    hasIndexHtml &&
    ["HTML", "CSS", "JavaScript", "Unknown"].includes(mainLanguage);

  // 1. Runtimes
  const runtimes: RuntimeRequirement[] = [];
  const nvmrc = manifests[".nvmrc"]?.trim();
  const nodeVerFile = manifests[".node-version"]?.trim();
  const pkgEngines = packageJson?.engines as Record<string, unknown> | undefined;
  const enginesNode = typeof pkgEngines?.node === "string" ? pkgEngines.node.trim() : undefined;
  if (nvmrc || nodeVerFile || enginesNode || hasPkgJson) {
    const rawVer = nvmrc || nodeVerFile || enginesNode;
    const source = nvmrc
      ? "from .nvmrc"
      : nodeVerFile
        ? "from .node-version"
        : enginesNode
          ? "from package.json engines.node"
          : "from package.json";
    runtimes.push({
      name: "Node.js",
      version: rawVer ? rawVer.replace(/^v/, "") : undefined,
      packageManager: hasPnpmLock ? "pnpm" : hasYarnLock ? "yarn" : "npm",
      downloadUrl: "https://nodejs.org/en/download",
      checkCommand: "node -v",
      source,
      verified: true,
    });
  }

  const pyVerFile = manifests[".python-version"]?.trim();
  const runtimeTxt = manifests["runtime.txt"]?.trim();
  const pyProjectVer = manifests["pyproject.toml"]?.match(/requires-python\s*=\s*["']([^"']+)["']/)?.[1];
  if (pyVerFile || runtimeTxt || pyProjectVer || hasRequirements || hasPyproject || mainLanguage === "Python") {
    const runtimeTxtVer = runtimeTxt?.replace(/^python-/i, "").trim();
    const rawVer = pyVerFile || runtimeTxtVer || pyProjectVer;
    const source = pyVerFile
      ? "from .python-version"
      : runtimeTxt
        ? "from runtime.txt"
        : pyProjectVer
          ? "from pyproject.toml requires-python"
          : hasRequirements
            ? "from requirements.txt"
            : "from Python source files";
    runtimes.push({
      name: "Python",
      version: rawVer || undefined,
      packageManager: "pip",
      downloadUrl: "https://www.python.org/downloads/",
      checkCommand: "python --version",
      source,
      verified: Boolean(pyVerFile || runtimeTxt || pyProjectVer || hasRequirements || hasPyproject),
    });
  }

  const goVer = manifests["go.mod"]?.match(/^go\s+([0-9.]+)/m)?.[1];
  if (hasGoMod || mainLanguage === "Go") {
    runtimes.push({
      name: "Go",
      version: goVer || undefined,
      packageManager: "go",
      downloadUrl: "https://go.dev/dl/",
      checkCommand: "go version",
      source: hasGoMod ? "from go.mod" : "from Go source files",
      verified: hasGoMod,
    });
  }

  const javaVer =
    manifests["pom.xml"]?.match(/<java\.version>([^<]+)<\/java\.version>/)?.[1] ||
    manifests["pom.xml"]?.match(/<maven\.compiler\.source>([^<]+)<\/maven\.compiler\.source>/)?.[1];
  if (hasPom || mainLanguage === "Java") {
    runtimes.push({
      name: "Java",
      version: javaVer?.trim() || undefined,
      packageManager: hasPom ? "Maven (mvn)" : undefined,
      downloadUrl: "https://adoptium.net/",
      checkCommand: "java -version",
      source: hasPom ? "from pom.xml" : "from Java source files",
      verified: hasPom,
    });
  }

  // 2. Install commands
  const installCommands: string[] = [];
  const installSources: string[] = [];
  const pmRunPrefix = hasPnpmLock ? "pnpm" : hasYarnLock ? "yarn" : "npm run";
  if (hasPkgJson) {
    installCommands.push(
      hasPnpmLock ? "pnpm install" : hasYarnLock ? "yarn install" : "npm install"
    );
    installSources.push(
      hasPnpmLock ? "pnpm-lock.yaml" : hasYarnLock ? "yarn.lock" : "package.json"
    );
  }
  if (hasRequirements) {
    installCommands.push("pip install -r requirements.txt");
    installSources.push("requirements.txt");
  } else if (hasPyproject) {
    installCommands.push("pip install -e .");
    installSources.push("pyproject.toml");
  }
  if (hasGoMod) {
    installCommands.push("go mod download");
    installSources.push("go.mod");
  }
  if (hasPom) {
    installCommands.push("mvn install");
    installSources.push("pom.xml");
  }

  // 3. Environment variables (names only, never values)
  const envMap = new Map<string, EnvVarDetail>();
  const envTemplateFile = [".env.example", ".env.sample", ".env.template"].find(
    (k) => Boolean(manifests[k]) || files.some((f) => f.path.toLowerCase() === k)
  );
  if (envTemplateFile && manifests[envTemplateFile]) {
    const lines = manifests[envTemplateFile].split("\n");
    let pendingComment = "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        pendingComment = "";
        continue;
      }
      if (trimmed.startsWith("#")) {
        pendingComment = trimmed.replace(/^#+\s*/, "").trim();
        continue;
      }
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx > 0) {
        const rawKey = trimmed.slice(0, eqIdx).replace(/^export\s+/i, "").trim();
        const inlineComment = trimmed.slice(eqIdx + 1).match(/#\s*(.+)$/)?.[1]?.trim();
        if (/^[A-Z][A-Z0-9_]{1,}$/.test(rawKey)) {
          envMap.set(rawKey, {
            name: rawKey,
            meaning: inlineComment || pendingComment || `Declared in ${envTemplateFile}`,
            source: `from ${envTemplateFile}`,
          });
        }
        pendingComment = "";
      }
    }
  }

  const envPatterns = [
    /process\.env\.([A-Z][A-Z0-9_]+)/g,
    /process\.env\[["']([A-Z][A-Z0-9_]+)["']\]/g,
    /import\.meta\.env\.([A-Z][A-Z0-9_]+)/g,
    /os\.getenv\(\s*["']([A-Z][A-Z0-9_]+)["']/g,
    /os\.environ\.get\(\s*["']([A-Z][A-Z0-9_]+)["']/g,
    /os\.environ\[["']([A-Z][A-Z0-9_]+)["']\]/g,
    /System\.getenv\(\s*["']([A-Z][A-Z0-9_]+)["']/g,
  ];
  for (const [filePath, content] of Object.entries(fileContents)) {
    for (const regex of envPatterns) {
      regex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(content)) !== null) {
        const key = match[1];
        if (!envMap.has(key)) {
          envMap.set(key, {
            name: key,
            meaning: `Read in ${filePath}`,
            source: `from ${filePath}`,
          });
        }
      }
    }
  }
  const envVarDetails = Array.from(envMap.values()).sort((a, b) => a.name.localeCompare(b.name));

  // 4. Other setup needs (Docker, migrations, seed, build)
  const otherNeeds: SetupOtherNeed[] = [];
  const scripts = packageJson?.scripts ? (packageJson.scripts as Record<string, string>) : {};

  if (composeFile) {
    otherNeeds.push({
      kind: "docker",
      title: "Start container services",
      description: `Container services are defined in ${composeFile.path}.`,
      command: "docker compose up -d",
      expectedResult: "Containers start cleanly in the background.",
      source: `from ${composeFile.path}`,
      verified: true,
    });
  } else if (hasDockerfile) {
    otherNeeds.push({
      kind: "docker",
      title: "Build Docker image (optional)",
      description: "A Dockerfile is included for containerized execution.",
      command: "docker build -t app .",
      expectedResult: "Docker image builds without errors.",
      source: "from Dockerfile",
      verified: true,
    });
  }

  if (files.some((f) => f.path.toLowerCase().includes("prisma/schema.prisma"))) {
    otherNeeds.push({
      kind: "migration",
      title: "Run Prisma database migrations",
      description: "Prisma schema detected in prisma/schema.prisma.",
      command: "npx prisma migrate dev",
      expectedResult: "Database schema is synchronized with Prisma migrations.",
      source: "from prisma/schema.prisma",
      verified: true,
    });
  } else if (files.some((f) => f.path.toLowerCase() === "alembic.ini")) {
    otherNeeds.push({
      kind: "migration",
      title: "Run Alembic database migrations",
      description: "Alembic migration config detected in alembic.ini.",
      command: "alembic upgrade head",
      expectedResult: "Database migrations apply to the latest revision.",
      source: "from alembic.ini",
      verified: true,
    });
  } else if (scripts.migrate) {
    otherNeeds.push({
      kind: "migration",
      title: "Run database migrations",
      description: "Migration script declared in package.json.",
      command: `${pmRunPrefix} migrate`,
      expectedResult: "Migration script exits with code 0.",
      source: "from package.json scripts.migrate",
      verified: true,
    });
  }

  if (scripts.seed) {
    otherNeeds.push({
      kind: "seed",
      title: "Seed initial data",
      description: "Seed script declared in package.json.",
      command: `${pmRunPrefix} seed`,
      expectedResult: "Seed data is inserted without errors.",
      source: "from package.json scripts.seed",
      verified: true,
    });
  }

  if (scripts.build && !isStaticSite) {
    otherNeeds.push({
      kind: "build",
      title: "Build production bundle (if running production mode)",
      description: "Build script declared in package.json.",
      command: `${pmRunPrefix} build`,
      expectedResult: "Production build completes with 0 errors.",
      source: "from package.json scripts.build",
      verified: true,
    });
  }

  // 5. Run command & explicit port URL (only if code or README states it)
  let runCommand: string | undefined;
  let runSource: string | undefined;
  let runVerified = false;

  if (scripts.dev) {
    runCommand = `${pmRunPrefix} dev`;
    runSource = "from package.json scripts.dev";
    runVerified = true;
  } else if (scripts.start) {
    runCommand = hasPnpmLock ? "pnpm start" : hasYarnLock ? "yarn start" : "npm start";
    runSource = "from package.json scripts.start";
    runVerified = true;
  } else if (hasMakefile && /^run\s*:/m.test(manifests["Makefile"] || "")) {
    runCommand = "make run";
    runSource = "from Makefile run target";
    runVerified = true;
  } else {
    const pyEntry = files.find((f) => /^(src\/)?(main|app|manage|server|run)\.py$/i.test(f.path));
    const goEntry = files.find((f) => /^(cmd\/.*\/)?main\.go$/i.test(f.path));
    if (pyEntry) {
      runCommand =
        pyEntry.name.toLowerCase() === "manage.py"
          ? `python ${pyEntry.path} runserver`
          : `python ${pyEntry.path}`;
      runSource = `from ${pyEntry.path}`;
      runVerified = false;
    } else if (goEntry) {
      runCommand = goEntry.path === "main.go" ? "go run ." : `go run ./${goEntry.path}`;
      runSource = `from ${goEntry.path}`;
      runVerified = false;
    }
  }

  let runPortUrl: string | undefined;
  let runPortSource: string | undefined;
  if (readmeText) {
    const urlMatch = readmeText.match(/https?:\/\/(?:localhost|127\.0\.0\.1):\d{2,5}/i);
    if (urlMatch) {
      runPortUrl = urlMatch[0];
      runPortSource = "from README.md";
    }
  }
  if (!runPortUrl) {
    const scriptStr = Object.values(scripts).join(" ");
    const scriptPort = scriptStr.match(/(?:--port|-p)\s+(\d{2,5})/)?.[1];
    if (scriptPort) {
      runPortUrl = `http://localhost:${scriptPort}`;
      runPortSource = "from package.json scripts";
    } else if (manifests["Dockerfile"]) {
      const exposePort = manifests["Dockerfile"].match(/^EXPOSE\s+(\d{2,5})/im)?.[1];
      if (exposePort) {
        runPortUrl = `http://localhost:${exposePort}`;
        runPortSource = "from Dockerfile EXPOSE";
      }
    }
  }

  // 6. Test command (only if one exists)
  let testCommand: string | undefined;
  let testSource: string | undefined;
  let testVerified = false;
  if (
    typeof scripts.test === "string" &&
    scripts.test.trim() &&
    !scripts.test.includes("no test specified")
  ) {
    testCommand = hasPnpmLock ? "pnpm test" : hasYarnLock ? "yarn test" : "npm test";
    testSource = "from package.json scripts.test";
    testVerified = true;
  } else if (
    dependencies.some((d) => d.name.toLowerCase() === "pytest") ||
    files.some((f) => f.name.toLowerCase() === "pytest.ini") ||
    Boolean(manifests["pyproject.toml"]?.includes("[tool.pytest"))
  ) {
    testCommand = "pytest";
    testSource = files.some((f) => f.name.toLowerCase() === "pytest.ini")
      ? "from pytest.ini"
      : "from pytest dependency";
    testVerified = true;
  } else if (files.some((f) => f.path.endsWith("_test.go"))) {
    testCommand = "go test ./...";
    testSource = "from *_test.go files";
    testVerified = true;
  } else if (hasPom && files.some((f) => f.path.includes("src/test/"))) {
    testCommand = "mvn test";
    testSource = "from pom.xml";
    testVerified = true;
  } else if (hasMakefile && /^test\s*:/m.test(manifests["Makefile"] || "")) {
    testCommand = "make test";
    testSource = "from Makefile test target";
    testVerified = true;
  }

  // 7. Common problems (only if README explicitly has a troubleshooting / FAQ / common issues section)
  const commonProblems: CommonProblemItem[] = [];
  if (readmeText) {
    const lines = readmeText.split("\n");
    let inTrouble = false;
    for (let idx = 0; idx < lines.length; idx++) {
      const t = lines[idx].trim();
      if (/^#{1,3}\s+(troubleshooting|common\s+(issues|problems)|known\s+issues|faq)/i.test(t)) {
        inTrouble = true;
        continue;
      }
      if (inTrouble && /^#{1,2}\s+/.test(t)) {
        break;
      }
      if (inTrouble && (t.startsWith("- ") || t.startsWith("* ") || /^###\s+/.test(t))) {
        const cleanText = t.replace(/^(-|\*|###)\s+/, "").trim();
        if (cleanText && commonProblems.length < 5) {
          commonProblems.push({
            issue: cleanText,
            solution: "See README Troubleshooting section.",
            source: `from README.md line ${idx + 1}`,
          });
        }
      }
    }
  }

  return {
    isStaticSite,
    runtimes,
    installCommands,
    installSource: installSources.length > 0 ? `from ${installSources.join(", ")}` : undefined,
    installVerified: installCommands.length > 0,
    envTemplateFile,
    envVarDetails,
    otherNeeds,
    runCommand,
    runSource,
    runVerified,
    runPortUrl,
    runPortSource,
    testCommand,
    testSource,
    testVerified,
    commonProblems,
  };
}

function computePackagesAndStartHere(
  files: RepoFile[],
  dependencies: RepoDependency[],
  fileContents: Record<string, string>
): { mainPackages: MainPackageItem[]; startHere: StartHereItem[] } {
  const pkgUsage: Record<string, Set<string>> = {};
  const importTargets: Record<string, number> = {};

  Object.entries(fileContents).forEach(([filePath, content]) => {
    // Match ES/TS/CommonJS/Python imports
    const importRegex = /(?:import\s+[\s\S]*?\s+from\s+["']([^"']+)["']|require\(\s*["']([^"']+)["']\s*\)|^\s*(?:from|import)\s+([A-Za-z0-9_.-]+))/gm;
    let match: RegExpExecArray | null;
    while ((match = importRegex.exec(content)) !== null) {
      const spec = match[1] || match[2] || match[3];
      if (!spec) continue;
      if (spec.startsWith(".") || spec.startsWith("@/")) {
        // Internal import
        const normalized = spec.replace(/^@\//, "src/").replace(/^\.\//, "");
        importTargets[normalized] = (importTargets[normalized] || 0) + 1;
      } else {
        // Third-party package
        const pkgName = spec.startsWith("@")
          ? spec.split("/").slice(0, 2).join("/")
          : spec.split("/")[0];
        if (!pkgUsage[pkgName]) pkgUsage[pkgName] = new Set();
        pkgUsage[pkgName].add(filePath);
      }
    }
  });

  const mainPackages: MainPackageItem[] = dependencies
    .map((dep) => {
      const usedSet = pkgUsage[dep.name];
      const usedIn = usedSet ? Array.from(usedSet) : [];
      return {
        name: dep.name,
        importCount: usedIn.length,
        usedIn,
        manifest: dep.source,
      };
    })
    .sort((a, b) => b.importCount - a.importCount)
    .slice(0, 8);

  // Rank Start Here files: entry points + most-imported source files
  const candidates = files
    .filter((f) => f.type === "blob")
    .map((f) => {
      const base = f.name.toLowerCase();
      let score = 0;
      let reason = "Core source module";

      if (f.path === "README.md" || f.path === "readme.md") {
        score += 100;
        reason = "Project documentation and overview";
      } else if (
        f.path === "package.json" ||
        f.path === "pyproject.toml" ||
        f.path === "go.mod" ||
        f.path === "requirements.txt" ||
        f.path === "pom.xml"
      ) {
        score += 95;
        reason = "Manifest listing dependencies and scripts";
      } else if (
        base === "app.tsx" ||
        base === "app.ts" ||
        base === "main.tsx" ||
        base === "main.ts" ||
        base === "main.py" ||
        base === "main.go" ||
        base === "index.tsx" ||
        base === "index.ts" ||
        base === "index.js"
      ) {
        score += 90;
        reason = "Application entry point";
      } else {
        const stem = f.path.replace(/\.[^.]+$/, "");
        const refs = importTargets[stem] || 0;
        if (refs > 0) {
          score += 50 + refs * 10;
          reason = `Imported by ${refs} scanned module${refs > 1 ? "s" : ""}`;
        } else if (inferSourceLanguage(f.path)) {
          score += f.path.startsWith("src/") ? 20 : 10;
          reason = `Primary ${inferSourceLanguage(f.path)} source file`;
        }
      }

      return { path: f.path, reason, score };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ path, reason }) => ({ path, reason }));

  return { mainPackages, startHere: candidates };
}

function getNodeType(path: string): { type: string; group: number } {
  if (path.endsWith(".tsx") || path.endsWith(".jsx")) return { type: "react", group: 2 };
  if (path.endsWith(".ts") || path.endsWith(".js") || path.endsWith(".py") || path.endsWith(".go")) {
    return { type: "ts", group: 3 };
  }
  if (
    path.endsWith(".json") ||
    path.endsWith(".config.ts") ||
    path.endsWith(".config.js") ||
    path.endsWith(".yml") ||
    path.endsWith(".yaml")
  ) {
    return { type: "config", group: 4 };
  }
  return { type: "react", group: 1 };
}

function buildGraphFromFiles(
  files: RepoFile[],
  importGraph: Map<string, Set<string>>,
  pkgName?: string
): GraphData {
  const blobs = files.filter((f) => f.type === "blob");
  const connectedIds = new Set<string>();
  importGraph.forEach((targets, source) => {
    if (targets.size > 0) {
      connectedIds.add(source);
      targets.forEach((t) => connectedIds.add(t));
    }
  });

  const priority = blobs
    .filter((f) => !f.path.includes("node_modules") && !f.path.includes(".git/"))
    .sort((a, b) => {
      const score = (p: string) =>
        (connectedIds.has(p) ? 20 : 0) +
        (p.includes("App.") || p.includes("main.") || p.includes("index.") ? 10 : 0) +
        (p.startsWith("src/") ? 5 : 0) +
        (p === "package.json" ? 8 : 0);
      return score(b.path) - score(a.path);
    })
    .slice(0, 30);

  if (priority.length === 0) {
    return {
      nodes: [{ id: pkgName || "src/index.ts", group: 1, val: 10, type: "react" }],
      links: [],
    };
  }

  const nodes: GraphNode[] = priority.map((f, i) => {
    const { type, group } = getNodeType(f.path);
    const isEntry =
      f.path.includes("App.") || f.path.includes("main.") || f.path.includes("index.") || i === 0;
    return {
      id: f.path,
      group: isEntry ? 1 : group,
      val: isEntry ? 10 : Math.max(3, Math.min(8, Math.ceil((f.size || 500) / 800))),
      type,
    };
  });

  const nodeIds = new Set(nodes.map((n) => n.id));
  const links: GraphLink[] = [];
  importGraph.forEach((targets, source) => {
    if (!nodeIds.has(source)) return;
    targets.forEach((target) => {
      if (nodeIds.has(target) && source !== target) {
        links.push({ source, target });
      }
    });
  });

  return { nodes, links };
}

function maskSecret(raw: string): string {
  const s = raw.trim();
  if (s.length <= 8) return "****";
  return `${s.slice(0, 4)}****${s.slice(-4)}`;
}

function resolveImportPath(fromPath: string, spec: string, fileSet: Set<string>): string | null {
  let target = spec;
  if (spec.startsWith("@/")) {
    target = "src/" + spec.slice(2);
  } else if (spec.startsWith(".")) {
    const dirParts = fromPath.split("/").slice(0, -1);
    for (const part of spec.split("/")) {
      if (part === "." || part === "") continue;
      if (part === "..") dirParts.pop();
      else dirParts.push(part);
    }
    target = dirParts.join("/");
  } else {
    return null;
  }

  const candidates = [
    target,
    `${target}.ts`,
    `${target}.tsx`,
    `${target}.js`,
    `${target}.jsx`,
    `${target}.mjs`,
    `${target}.py`,
    `${target}/index.ts`,
    `${target}/index.tsx`,
    `${target}/index.js`,
    `${target}/__init__.py`,
  ];
  for (const c of candidates) {
    if (fileSet.has(c)) return c;
  }
  return "__BROKEN__";
}

function parseResolvedImports(
  fileContents: Record<string, string>,
  fileSet: Set<string>
): { importGraph: Map<string, Set<string>>; brokenImports: TechDebtAffectedFile[] } {
  const brokenImports: TechDebtAffectedFile[] = [];
  const importGraph = new Map<string, Set<string>>();

  for (const [filePath, content] of Object.entries(fileContents)) {
    if (inferSourceLanguage(filePath) === null) continue;
    const lines = content.split("\n");
    for (let idx = 0; idx < lines.length; idx++) {
      const lineText = lines[idx];
      const m = lineText.match(
        /(?:import\s+(?:[\s\S]*?\s+from\s+)?|require\s*\(\s*)["']([^"']+)["']/
      );
      if (!m) continue;
      const spec = m[1];
      if (!spec.startsWith(".") && !spec.startsWith("@/")) continue;
      const resolved = resolveImportPath(filePath, spec, fileSet);
      if (resolved === "__BROKEN__") {
        brokenImports.push({
          path: filePath,
          line: idx + 1,
          detail: `Unresolved import "${spec}"`,
        });
      } else if (resolved) {
        if (!importGraph.has(filePath)) importGraph.set(filePath, new Set());
        importGraph.get(filePath)!.add(resolved);
      }
    }
  }

  return { importGraph, brokenImports };
}

function buildTechDebtItems(
  files: RepoFile[],
  pkg?: Record<string, unknown>,
  manifests: Record<string, string> = {},
  fileContents: Record<string, string> = {},
  precomputedImports?: { importGraph: Map<string, Set<string>>; brokenImports: TechDebtAffectedFile[] }
): { items: TechDebtItem[]; checksRan: string[] } {
  const sourceContentsList = Object.entries(fileContents).filter(
    ([p]) => inferSourceLanguage(p) !== null
  );
  const scannedCount = sourceContentsList.length;
  const totalSourceCount = files.filter((f) => inferSourceLanguage(f.path) !== null).length;
  const isPartialScan = totalSourceCount > scannedCount;

  const items: TechDebtItem[] = [];
  const checksRan = [
    "Secret-looking strings",
    "Broken relative imports",
    "Circular imports",
    isPartialScan ? "Unused dependencies (skipped on partial scan)" : "Unused dependencies",
    "Missing lockfile",
    "Oversized source files (>100 KB)",
    "TODO / FIXME & debug leftovers",
    "Missing automated tests",
    "tsconfig.json strict flag",
  ];

  const fileSet = new Set(files.map((f) => f.path));

  // 1. Secret-looking strings (Critical)
  const secretFiles: TechDebtAffectedFile[] = [];
  const secretPatterns: RegExp[] = [
    /\b(sk-[A-Za-z0-9]{20,})\b/,
    /\b(ghp_[A-Za-z0-9]{20,})\b/,
    /\b(AIza[0-9A-Za-z_-]{30,})\b/,
    /\b(AKIA[0-9A-Z]{16})\b/,
    /(?:api_key|secret_key|private_key|auth_token|password)\s*[:=]\s*["']([^"'\s]{10,})["']/i,
  ];
  for (const [filePath, content] of Object.entries(fileContents)) {
    if (inferSourceLanguage(filePath) === null) continue;
    const lines = content.split("\n");
    for (let idx = 0; idx < lines.length; idx++) {
      const lineText = lines[idx];
      if (/example|placeholder|your[-_]?|xxx|dummy|test/i.test(lineText)) continue;
      for (const rx of secretPatterns) {
        const m = lineText.match(rx);
        if (m && m[1]) {
          secretFiles.push({
            path: filePath,
            line: idx + 1,
            detail: maskSecret(m[1]),
          });
          break;
        }
      }
    }
  }
  if (secretFiles.length > 0) {
    items.push({
      id: "td-secrets",
      severity: "critical",
      title: `${secretFiles.length} Potential Hardcoded Secret${secretFiles.length === 1 ? "" : "s"} (in ${scannedCount} scanned files)`,
      description: `Found secret-looking literal(s) such as ${secretFiles[0].detail} in ${secretFiles[0].path}:${secretFiles[0].line} (across ${scannedCount} scanned file${scannedCount === 1 ? "" : "s"}).`,
      file: secretFiles[0].path,
      affectedFiles: secretFiles,
    });
  }

  // 2. Broken relative imports + 3. Circular imports
  const { importGraph, brokenImports } =
    precomputedImports || parseResolvedImports(fileContents, fileSet);

  if (brokenImports.length > 0) {
    items.push({
      id: "td-broken-imports",
      severity: "critical",
      title: `${brokenImports.length} Broken Relative Import${brokenImports.length === 1 ? "" : "s"} (in ${scannedCount} scanned files)`,
      description: `${brokenImports[0].detail} in ${brokenImports[0].path}:${brokenImports[0].line} (checked ${scannedCount} scanned file${scannedCount === 1 ? "" : "s"}).`,
      file: brokenImports[0].path,
      affectedFiles: brokenImports,
    });
  }

  // Cycle detection in scanned import graph
  const cycleFiles: TechDebtAffectedFile[] = [];
  const seenInCycle = new Set<string>();
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const dfsCycle = (node: string, stack: string[]) => {
    visiting.add(node);
    stack.push(node);
    for (const nxt of importGraph.get(node) || []) {
      if (visiting.has(nxt)) {
        const cycleStart = stack.indexOf(nxt);
        const cyclePath = stack.slice(cycleStart).concat(nxt);
        for (const f of stack.slice(cycleStart)) {
          if (!seenInCycle.has(f)) {
            seenInCycle.add(f);
            cycleFiles.push({
              path: f,
              detail: cyclePath.map((p) => p.split("/").pop()).join(" -> "),
            });
          }
        }
      } else if (!visited.has(nxt)) {
        dfsCycle(nxt, stack);
      }
    }
    stack.pop();
    visiting.delete(node);
    visited.add(node);
  };
  for (const node of importGraph.keys()) {
    if (!visited.has(node)) dfsCycle(node, []);
  }
  if (cycleFiles.length > 0) {
    items.push({
      id: "td-circular",
      severity: "warning",
      title: `Circular Import Detected (${cycleFiles.length} File${cycleFiles.length === 1 ? "" : "s"} in ${scannedCount} scanned files)`,
      description: `Cycle detected: ${cycleFiles[0].detail}.`,
      file: cycleFiles[0].path,
      affectedFiles: cycleFiles,
    });
  }

  // 4. Unused dependencies (Warning) — skipped when scan is partial to avoid false alerts
  if (!isPartialScan && pkg?.dependencies && sourceContentsList.length > 0 && manifests["package.json"]) {
    const pkgLines = manifests["package.json"].split("\n");
    const declaredDeps = Object.keys(pkg.dependencies as Record<string, unknown>);
    const ignoredBuildDeps = new Set([
      "typescript",
      "tailwindcss",
      "postcss",
      "autoprefixer",
      "vite",
      "eslint",
      "prettier",
    ]);
    const allSourceText = sourceContentsList.map(([, c]) => c).join("\n");
    const unusedAffected: TechDebtAffectedFile[] = [];
    for (const depName of declaredDeps) {
      if (depName.startsWith("@types/") || ignoredBuildDeps.has(depName)) continue;
      const escaped = depName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const usedRegex = new RegExp(`["']${escaped}(?:/[^"']*)?["']`);
      if (!usedRegex.test(allSourceText)) {
        const lineIdx = pkgLines.findIndex((l) => l.includes(`"${depName}"`));
        unusedAffected.push({
          path: "package.json",
          line: lineIdx >= 0 ? lineIdx + 1 : undefined,
          detail: `Unused dependency "${depName}"`,
        });
      }
    }
    if (unusedAffected.length > 0) {
      items.push({
        id: "td-unused-deps",
        severity: "warning",
        title: `${unusedAffected.length} Potentially Unused Dependenc${unusedAffected.length === 1 ? "y" : "ies"}`,
        description: `Declared in package.json dependencies but not imported in the ${sourceContentsList.length} scanned source file(s).`,
        file: "package.json",
        affectedFiles: unusedAffected,
      });
    }
  }

  // 5. Missing lockfile (Warning)
  const hasPkgJson = files.some((f) => f.path.toLowerCase() === "package.json");
  const hasLockfile = files.some((f) =>
    ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb"].includes(
      f.path.toLowerCase()
    )
  );
  if (hasPkgJson && !hasLockfile) {
    items.push({
      id: "td-lockfile",
      severity: "warning",
      title: "Missing Package Lockfile",
      description:
        "package.json exists without package-lock.json, pnpm-lock.yaml, yarn.lock, or bun.lockb.",
      file: "package.json",
      affectedFiles: [{ path: "package.json", detail: "No lockfile in repository root" }],
    });
  }

  // 6. Oversized source files > 100 KB (Info), sorted largest first
  const largeFiles = files
    .filter((f) => f.size > 100 * 1024 && inferSourceLanguage(f.path) !== null)
    .sort((a, b) => b.size - a.size);
  if (largeFiles.length > 0) {
    items.push({
      id: "td-large",
      severity: "info",
      title: `${largeFiles.length} Oversized Source File${largeFiles.length === 1 ? "" : "s"} (>100 KB)`,
      description: `Largest file is ${largeFiles[0].path} (${(largeFiles[0].size / 1024).toFixed(1)} KB).`,
      file: largeFiles[0].path,
      affectedFiles: largeFiles.map((f) => ({ path: f.path, size: f.size })),
    });
  }

  // 7. TODO / FIXME & debug leftovers (Info)
  const todoAndDebug: TechDebtAffectedFile[] = [];
  for (const [filePath, content] of sourceContentsList) {
    const lines = content.split("\n");
    for (let idx = 0; idx < lines.length; idx++) {
      const lineText = lines[idx];
      const todoMatch = lineText.match(/\b(TODO|FIXME|HACK)\b/);
      if (todoMatch) {
        todoAndDebug.push({
          path: filePath,
          line: idx + 1,
          detail: `${todoMatch[1]} comment`,
        });
        continue;
      }
      if (/\bdebugger\b/.test(lineText) || /\bconsole\.log\s*\(/.test(lineText)) {
        todoAndDebug.push({
          path: filePath,
          line: idx + 1,
          detail: /\bdebugger\b/.test(lineText) ? "debugger statement" : "console.log()",
        });
      }
    }
  }
  if (todoAndDebug.length > 0) {
    items.push({
      id: "td-todos",
      severity: "info",
      title: `${todoAndDebug.length} TODO / Debug Leftover${todoAndDebug.length === 1 ? "" : "s"} (in ${scannedCount} scanned files)`,
      description: `Found in ${todoAndDebug[0].path}:${todoAndDebug[0].line} (${todoAndDebug[0].detail}) across ${scannedCount} scanned file${scannedCount === 1 ? "" : "s"}.`,
      file: todoAndDebug[0].path,
      affectedFiles: todoAndDebug,
    });
  }

  // 8. Missing automated tests (Info)
  const hasTests = files.some((f) => {
    const p = f.path.toLowerCase();
    const n = f.name.toLowerCase();
    return (
      p.includes(".test.") ||
      p.includes(".spec.") ||
      p.includes("__tests__") ||
      p.includes("/tests/") ||
      p.startsWith("tests/") ||
      p.includes("src/test/") ||
      n.startsWith("test_") ||
      n.endsWith("_test.py") ||
      n.endsWith("_test.go")
    );
  });
  if (!hasTests && files.some((f) => inferSourceLanguage(f.path) !== null)) {
    const pkgPath = files.find((f) => f.path === "package.json")?.path;
    items.push({
      id: "td-tests",
      severity: "info",
      title: "Missing Automated Test Suite",
      description:
        "No test files (*.test.*, *.spec.*, test_*.py, *_test.go, or tests/) were found in the file tree.",
      file: pkgPath,
      affectedFiles: pkgPath ? [{ path: pkgPath, detail: "No test files found" }] : undefined,
    });
  }

  // 9. tsconfig.json strict: false (Info) — ONLY if tsconfig.json was read and says so
  if (manifests["tsconfig.json"]) {
    const tsLines = manifests["tsconfig.json"].split("\n");
    const strictOffIdx = tsLines.findIndex((l) => /"strict"\s*:\s*false/i.test(l));
    if (strictOffIdx >= 0) {
      items.push({
        id: "td-tsconfig-strict",
        severity: "info",
        title: `strict is off in tsconfig.json line ${strictOffIdx + 1}`,
        description: `tsconfig.json explicitly sets "strict": false on line ${strictOffIdx + 1}.`,
        file: "tsconfig.json",
        affectedFiles: [
          {
            path: "tsconfig.json",
            line: strictOffIdx + 1,
            detail: '"strict": false',
          },
        ],
      });
    }
  }

  return { items, checksRan };
}

function generateArtifacts(
  name: string,
  fullName: string,
  description: string,
  mainLanguage: string,
  files: RepoFile[],
  dependencies: RepoDependency[],
  techDebtItems: TechDebtItem[],
  pkg?: Record<string, unknown>,
  existingReadme?: string
) {
  const scripts = pkg?.scripts ? (pkg.scripts as Record<string, string>) : {};

  const readme =
    existingReadme && existingReadme.trim().length > 0
      ? existingReadme
      : `# ${name}\n\nNo README.md was found in this repository.\n\n## Tech Stack\n- Primary language: ${mainLanguage}\n- Indexed files: ${files.length}`;

  const depsSection =
    dependencies.length > 0
      ? dependencies.map((d) => `- \`${d.name}\` (${d.source})`).join("\n")
      : "- No third-party manifest dependencies detected";

  const setup = `# Setup & Dependencies

## Prerequisites
- Runtime matching \`${mainLanguage}\`
- Git

## 1. Clone Repository
\`\`\`bash
git clone https://github.com/${fullName}.git
cd ${name}
\`\`\`

## 2. Available Scripts
${Object.keys(scripts).length > 0
      ? Object.entries(scripts)
        .map(([k, v]) => `- \`npm run ${k}\`: \`${v}\``)
        .join("\n")
      : "- Refer to your manifest or build configuration to start the project."
    }

## 3. Dependencies (${dependencies.length})
${depsSection}`;

  const techdebt =
    techDebtItems.length > 0
      ? techDebtItems
        .map(
          (item) =>
            `### [${item.severity.toUpperCase()}] ${item.title}\n${item.description}${item.file ? `\n- Target: \`${item.file}\`` : ""
            }`
        )
        .join("\n\n")
      : "No technical debt issues detected.";

  const summarize = `${fullName}: ${description || `${mainLanguage} repository across ${files.length} files.`}`;

  return { summarize, readme, setup, techdebt };
}

export function parseGitHubUrl(url: string): { owner: string; repo: string } | null {
  const match = url
    .trim()
    .match(/^https?:\/\/(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/*$/i);
  if (!match) return null;
  return { owner: match[1], repo: match[2] };
}

function encodeGitHubPath(path: string): string {
  return path
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

export class AnalysisStageError extends Error {
  stage: string;
  label: string;
  progressError: ProgressError;

  constructor(stage: string, label: string, progressError: ProgressError) {
    super(`${progressError.reason} ${progressError.whatToDo}`.trim());
    this.stage = stage;
    this.label = label;
    this.progressError = progressError;
  }
}

function formatGitHubRateLimitError(res: Response): ProgressError {
  const resetHeader = res.headers.get("x-ratelimit-reset");
  if (resetHeader && /^\d+$/.test(resetHeader.trim())) {
    const resetAtMs = Number(resetHeader.trim()) * 1000;
    const resetDate = new Date(resetAtMs);
    const timeStr = resetDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return {
      title: "GitHub limit reached",
      reason: `Try again at ${timeStr}.`,
      whatToDo: "Or upload a local folder instead.",
      httpStatus: res.status,
      rawMessage: `HTTP ${res.status} (x-ratelimit-reset=${resetHeader.trim()})`,
      resetAtMs,
    };
  }
  return {
    title: "GitHub limit reached",
    reason: "GitHub API rate limit reached.",
    whatToDo: "Wait a few minutes and retry, or upload a local folder.",
    httpStatus: res.status,
    rawMessage: `HTTP ${res.status} (no x-ratelimit-reset header)`,
  };
}

export async function analyzeGitHubRepo(
  url: string,
  signal?: AbortSignal,
  onProgress?: OnProgressCallback
): Promise<AnalyzedRepo> {
  const reporter = createProgressReporter(onProgress);

  const failStage = (stage: string, label: string, progressError: ProgressError): never => {
    reporter.report({
      stage,
      status: "failed",
      label,
      error: progressError,
    });
    throw new AnalysisStageError(stage, label, progressError);
  };

  const parsed = parseGitHubUrl(url);
  if (!parsed) {
    failStage("repo_info", "Reading repository info", {
      title: "That link is not a GitHub repository.",
      reason: "Enter a public GitHub URL like https://github.com/facebook/react.",
      whatToDo: "",
      rawMessage: `Invalid URL: ${url}`,
    });
  }
  const { owner, repo } = parsed;

  reporter.report({
    stage: "repo_info",
    status: "running",
    label: "Reading repository info",
    detail: `${owner}/${repo}`,
  });

  let repoRes: Response;
  try {
    repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    failStage("repo_info", "Reading repository info", {
      title: "No connection",
      reason: "Check your internet and try again.",
      whatToDo: "",
      rawMessage: err instanceof Error ? err.message : "Network request failed",
    });
  }

  if (!repoRes.ok) {
    if (repoRes.status === 404) {
      failStage("repo_info", "Reading repository info", {
        title: "Repository not found",
        reason: "Check the link, and use a public repository.",
        whatToDo: "",
        httpStatus: 404,
        rawMessage: `GET /repos/${owner}/${repo} returned 404`,
      });
    }
    if (repoRes.status === 403 || repoRes.status === 429) {
      failStage("repo_info", "Reading repository info", formatGitHubRateLimitError(repoRes));
    }
    failStage("repo_info", "Reading repository info", {
      title: "Analysis failed",
      reason: `GitHub API returned HTTP ${repoRes.status}.`,
      whatToDo: "Retry in a moment.",
      httpStatus: repoRes.status,
      rawMessage: `GET /repos/${owner}/${repo} returned ${repoRes.status}`,
    });
  }

  const repoData = await repoRes.json();
  const defaultBranch: string = repoData.default_branch || "main";
  reporter.report({
    stage: "repo_info",
    status: "done",
    label: "Reading repository info",
    detail: `${owner}/${repo}, ${defaultBranch}`,
  });

  // Resolve pinned commit SHA
  reporter.report({
    stage: "pin_commit",
    status: "running",
    label: "Pinning the commit",
    detail: defaultBranch,
  });

  let commitSha: string | undefined;
  try {
    const commitRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/commits/${encodeURIComponent(defaultBranch)}`,
      { signal }
    );
    if (commitRes.ok) {
      const commitJson = await commitRes.json();
      commitSha = commitJson.sha;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    if (err instanceof AnalysisStageError) throw err;
  }

  if (commitSha) {
    reporter.report({
      stage: "pin_commit",
      status: "done",
      label: "Pinning the commit",
      detail: commitSha.slice(0, 7),
    });
  } else {
    reporter.report({
      stage: "pin_commit",
      status: "skipped",
      label: "Pinning the commit",
      detail: "Commit SHA unavailable, using branch head",
    });
  }

  const refForTree = commitSha || defaultBranch;
  reporter.report({
    stage: "file_tree",
    status: "running",
    label: "Reading the file list",
  });

  let treeRes: Response;
  try {
    treeRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(refForTree)}?recursive=1`,
      { signal }
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    failStage("file_tree", "Reading the file list", {
      title: "No connection",
      reason: "Check your internet and try again.",
      whatToDo: "",
      rawMessage: err instanceof Error ? err.message : "Network request failed",
    });
  }

  if (!treeRes.ok) {
    if (treeRes.status === 409 || treeRes.status === 404) {
      failStage("file_tree", "Reading the file list", {
        title: "Nothing to analyse",
        reason: "This repository has no files.",
        whatToDo: "",
        httpStatus: treeRes.status,
        rawMessage: `Tree request returned ${treeRes.status}`,
      });
    }
    if (treeRes.status === 403 || treeRes.status === 429) {
      failStage("file_tree", "Reading the file list", formatGitHubRateLimitError(treeRes));
    }
    failStage("file_tree", "Reading the file list", {
      title: "Analysis failed",
      reason: `Could not fetch file tree (HTTP ${treeRes.status}).`,
      whatToDo: "Retry in a moment.",
      httpStatus: treeRes.status,
      rawMessage: `GET /git/trees/${refForTree} returned ${treeRes.status}`,
    });
  }
  const treeJson = await treeRes.json();
  if (!commitSha && typeof treeJson.sha === "string") {
    commitSha = treeJson.sha;
  }

  const rawTree = Array.isArray(treeJson.tree) ? treeJson.tree : [];
  const treeTruncated = Boolean(treeJson.truncated);
  const allBlobs: RepoFile[] = rawTree
    .filter((item: { type: string; path: string }) => item.type === "blob" && !item.path.includes("node_modules/"))
    .map((item: { path: string; size?: number }) => ({
      path: item.path,
      name: item.path.split("/").pop() || item.path,
      size: item.size || 0,
      type: "blob" as const,
      language: inferDisplayLanguage(item.path),
    }));

  if (allBlobs.length === 0) {
    failStage("file_tree", "Reading the file list", {
      title: "Nothing to analyse",
      reason: "This repository has no files.",
      whatToDo: "",
      rawMessage: "Tree has 0 files",
    });
  }

  const treeNote = treeTruncated
    ? " (tree truncated)"
    : allBlobs.length > 500
    ? " (capped at 500)"
    : "";
  reporter.report({
    stage: "file_tree",
    status: "done",
    label: "Reading the file list",
    detail: `${allBlobs.length.toLocaleString()} files found${treeNote}`,
  });

  const files = allBlobs.slice(0, 500);
  const { breakdown: languageBreakdown, mainLanguage } = computeLanguageBreakdown(allBlobs);
  const { topFolders, extraFolderCount } = computeTopFolders(allBlobs);

  const languages: Record<string, number> = {};
  allBlobs.forEach((f) => {
    const lang = f.language || "Other";
    languages[lang] = (languages[lang] || 0) + 1;
  });

  // Fetch README + available manifests + runtime/env/docker/makefile in parallel at pinned commit
  const ref = commitSha || defaultBranch;
  const manifestPaths = [
    "package.json",
    "requirements.txt",
    "pyproject.toml",
    "go.mod",
    "pom.xml",
    ".nvmrc",
    ".node-version",
    ".python-version",
    "runtime.txt",
    ".env.example",
    ".env.sample",
    ".env.template",
    "Dockerfile",
    "Makefile",
    "tsconfig.json",
  ];
  const existingManifests = manifestPaths.filter((p) => allBlobs.some((f) => f.path === p));
  const readmeEntry = allBlobs.find((f) => f.path.toLowerCase() === "readme.md");

  const fetchRaw = async (path: string): Promise<string | null> => {
    try {
      const res = await fetch(
        `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${encodeGitHubPath(path)}`,
        { signal }
      );
      return res.ok ? await res.text() : null;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      return null;
    }
  };

  const projectTargets = [
    ...(readmeEntry ? [{ kind: "readme" as const, path: readmeEntry.path }] : []),
    ...existingManifests.map((p) => ({ kind: "manifest" as const, path: p })),
  ];

  let readmeText: string | null = null;
  const manifests: Record<string, string> = {};

  if (projectTargets.length === 0) {
    reporter.report({
      stage: "project_files",
      status: "skipped",
      label: "Reading project files",
      detail: "No README or manifest found",
    });
  } else {
    let projectDone = 0;
    const projectTotal = projectTargets.length;
    reporter.report({
      stage: "project_files",
      status: "running",
      label: "Reading project files",
      done: 0,
      total: projectTotal,
      detail: `0 of ${projectTotal}`,
    });

    await Promise.all(
      projectTargets.map(async (target) => {
        const text = await fetchRaw(target.path);
        if (target.kind === "readme") {
          readmeText = text;
        } else if (text) {
          manifests[target.path] = text;
        }
        projectDone += 1;
        reporter.report({
          stage: "project_files",
          status: "running",
          label: "Reading project files",
          done: projectDone,
          total: projectTotal,
          detail: `${projectDone} of ${projectTotal}`,
        });
      })
    );

    reporter.report({
      stage: "project_files",
      status: "done",
      label: "Reading project files",
      done: projectTotal,
      total: projectTotal,
      detail: `${projectTotal} of ${projectTotal}`,
    });
  }

  const { dependencies, packageJson } = parseManifestDependencies(manifests);

  // Fetch top source files (up to 10) for real import ranking
  const topSourcePaths = allBlobs
    .filter((f) => inferSourceLanguage(f.path) !== null && f.size < 80000)
    .sort((a, b) => {
      const rank = (p: string) =>
        (p.includes("App.") || p.includes("main.") || p.includes("index.") ? 10 : 0) +
        (p.startsWith("src/") ? 5 : 0);
      return rank(b.path) - rank(a.path);
    })
    .slice(0, 10)
    .map((f) => f.path);

  const fileContents: Record<string, string> = {};
  if (topSourcePaths.length === 0) {
    reporter.report({
      stage: "source_files",
      status: "skipped",
      label: "Reading source files",
      detail: "No source files under 80 KB",
    });
  } else {
    let sourceDone = 0;
    const sourceTotal = topSourcePaths.length;
    reporter.report({
      stage: "source_files",
      status: "running",
      label: "Reading source files",
      done: 0,
      total: sourceTotal,
      detail: `0 of ${sourceTotal}`,
    });

    await Promise.all(
      topSourcePaths.map(async (p) => {
        const text = await fetchRaw(p);
        if (text) {
          fileContents[p] = text;
          const fileObj = files.find((f) => f.path === p);
          if (fileObj) fileObj.content = text;
        }
        sourceDone += 1;
        reporter.report({
          stage: "source_files",
          status: "running",
          label: "Reading source files",
          done: sourceDone,
          total: sourceTotal,
          detail: `${sourceDone} of ${sourceTotal}`,
        });
      })
    );

    reporter.report({
      stage: "source_files",
      status: "done",
      label: "Reading source files",
      done: sourceTotal,
      total: sourceTotal,
      detail: `${sourceTotal} of ${sourceTotal}`,
    });
  }

  const { mainPackages, startHere } = computePackagesAndStartHere(allBlobs, dependencies, fileContents);
  const setupInfo = extractSetupInfo(
    allBlobs,
    dependencies,
    manifests,
    fileContents,
    mainLanguage !== "Unknown" ? mainLanguage : repoData.language || "Unknown",
    packageJson,
    readmeText || undefined
  );

  reporter.report({
    stage: "code_map",
    status: "running",
    label: "Finding imports and building the code map",
  });
  const parsedImports = parseResolvedImports(fileContents, new Set(allBlobs.map((f) => f.path)));
  const graphData = buildGraphFromFiles(files, parsedImports.importGraph, repo);
  reporter.report({
    stage: "code_map",
    status: "done",
    label: "Finding imports and building the code map",
    detail: `${Object.keys(fileContents).length} files scanned, ${graphData.links.length} connections found`,
  });

  reporter.report({
    stage: "tech_debt",
    status: "running",
    label: "Running tech debt checks",
  });
  const { items: techDebtItems, checksRan: techDebtChecks } = buildTechDebtItems(
    allBlobs,
    packageJson,
    manifests,
    fileContents,
    parsedImports
  );
  reporter.report({
    stage: "tech_debt",
    status: "done",
    label: "Running tech debt checks",
    detail: `${techDebtChecks.length} checks run, ${techDebtItems.length} findings`,
  });

  reporter.report({
    stage: "summary_prep",
    status: "running",
    label: "Writing the summary",
  });
  const hasReadme = Boolean(readmeText && readmeText.trim().length > 0);
  const artifacts = generateArtifacts(
    repo,
    `${owner}/${repo}`,
    repoData.description || "",
    mainLanguage !== "Unknown" ? mainLanguage : repoData.language || "Unknown",
    allBlobs,
    dependencies,
    techDebtItems,
    packageJson,
    readmeText || undefined
  );
  const aiSettings = getAISettings();
  const engineLabel =
    aiSettings.provider === "repoai"
      ? "RepoAI AI"
      : aiSettings.provider === "openai"
      ? "OpenAI"
      : aiSettings.provider === "groq"
      ? "Groq"
      : "Google Gemini";
  reporter.report({
    stage: "summary_prep",
    status: "done",
    label: "Writing the summary",
    detail: engineLabel,
  });

  return {
    id: `${owner}/${repo}`.toLowerCase(),
    name: repo,
    fullName: `${owner}/${repo}`,
    owner,
    source: "github",
    url,
    description: repoData.description || "",
    stars: typeof repoData.stargazers_count === "number" ? repoData.stargazers_count : undefined,
    forks: typeof repoData.forks_count === "number" ? repoData.forks_count : undefined,
    language: mainLanguage !== "Unknown" ? mainLanguage : repoData.language || "Unknown",
    mainLanguage,
    license: repoData.license?.spdx_id && repoData.license.spdx_id !== "NOASSERTION" ? repoData.license.spdx_id : undefined,
    defaultBranch,
    commitSha,
    commitShortSha: commitSha ? commitSha.slice(0, 7) : undefined,
    hasReadme,
    totalFiles: allBlobs.length,
    treeTruncated,
    languages,
    languageBreakdown,
    dependencies,
    topFolders,
    extraFolderCount,
    startHere,
    mainPackages,
    files,
    graphData,
    artifacts,
    techDebtItems,
    techDebtChecks,
    packageJson,
    setupInfo,
    analyzedAt: new Date().toISOString(),
    analysisSteps: reporter.getSnapshot(),
    analysisDurationMs: reporter.getTotalDurationMs(),
  };
}

export async function analyzeLocalFiles(
  fileList: FileList,
  onProgress?: OnProgressCallback
): Promise<AnalyzedRepo> {
  const reporter = createProgressReporter(onProgress);

  reporter.report({
    stage: "filter_folders",
    status: "running",
    label: "Filtering ignored folders",
  });
  const allRaw = Array.from(fileList).filter(
    (f) => !f.webkitRelativePath.includes("node_modules/") && !f.webkitRelativePath.includes(".git/")
  );

  if (allRaw.length === 0) {
    const errInfo: ProgressError = {
      title: "Nothing to analyse",
      reason: "This folder has no files.",
      whatToDo: "",
      rawMessage: "FileList contained 0 files after filtering node_modules and .git",
    };
    reporter.report({
      stage: "filter_folders",
      status: "failed",
      label: "Filtering ignored folders",
      error: errInfo,
    });
    throw new AnalysisStageError("filter_folders", "Filtering ignored folders", errInfo);
  }
  reporter.report({
    stage: "filter_folders",
    status: "done",
    label: "Filtering ignored folders",
    detail: `${allRaw.length.toLocaleString()} files kept`,
  });

  const rootFolder = allRaw[0]?.webkitRelativePath?.split("/")[0] || "local-project";
  const fileContents: Record<string, string> = {};
  const manifests: Record<string, string> = {};

  const allFilesMeta: RepoFile[] = allRaw.map((file) => {
    const relPath = file.webkitRelativePath
      ? file.webkitRelativePath.replace(`${rootFolder}/`, "")
      : file.name;
    return {
      path: relPath,
      name: file.name,
      size: file.size,
      type: "blob" as const,
      language: inferDisplayLanguage(relPath),
    };
  });

  const toRead = allRaw.slice(0, 500);
  let readDone = 0;
  reporter.report({
    stage: "read_files",
    status: "running",
    label: "Reading files",
    done: 0,
    total: toRead.length,
    detail: `0 of ${toRead.length}`,
  });

  const files: RepoFile[] = await Promise.all(
    toRead.map(async (file, idx) => {
      const meta = allFilesMeta[idx];
      const relPath = meta.path;
      let content: string | undefined;
      const isSetupConfig = [
        "package.json",
        "requirements.txt",
        "pyproject.toml",
        "go.mod",
        "pom.xml",
        ".nvmrc",
        ".node-version",
        ".python-version",
        "runtime.txt",
        ".env.example",
        ".env.sample",
        ".env.template",
        "Dockerfile",
        "Makefile",
        "tsconfig.json",
      ].includes(relPath);
      const lowerName = file.name.toLowerCase();
      const isAllowedEnv =
        lowerName === ".env.example" ||
        lowerName === ".env.sample" ||
        lowerName === ".env.template";
      const isBlockedEnv = lowerName.startsWith(".env") && !isAllowedEnv;
      if (
        !isBlockedEnv &&
        file.size < 100000 &&
        (isSetupConfig || /\.(ts|tsx|js|jsx|json|md|css|html|py|go|rs|toml|txt|xml)$/i.test(file.name))
      ) {
        try {
          content = await file.text();
          if (isSetupConfig) {
            manifests[relPath] = content;
          }
          if (!/^\.env/i.test(file.name)) {
            fileContents[relPath] = content;
          }
        } catch {
          content = undefined;
        }
      }
      readDone += 1;
      if (readDone === toRead.length || readDone % 10 === 0) {
        reporter.report({
          stage: "read_files",
          status: "running",
          label: "Reading files",
          done: readDone,
          total: toRead.length,
          detail: `${readDone} of ${toRead.length}`,
        });
      }
      return {
        ...meta,
        content,
      };
    })
  );

  reporter.report({
    stage: "read_files",
    status: "done",
    label: "Reading files",
    done: toRead.length,
    total: toRead.length,
    detail: `${toRead.length} of ${toRead.length}`,
  });

  const { breakdown: languageBreakdown, mainLanguage } = computeLanguageBreakdown(allFilesMeta);
  const { topFolders, extraFolderCount } = computeTopFolders(allFilesMeta);

  const languages: Record<string, number> = {};
  allFilesMeta.forEach((f) => {
    const lang = f.language || "Other";
    languages[lang] = (languages[lang] || 0) + 1;
  });

  const { dependencies, packageJson } = parseManifestDependencies(manifests);
  const readmeFile = files.find((f) => f.name.toLowerCase() === "readme.md");
  const hasReadme = Boolean(readmeFile?.content && readmeFile.content.trim().length > 0);
  const { mainPackages, startHere } = computePackagesAndStartHere(allFilesMeta, dependencies, fileContents);
  const setupInfo = extractSetupInfo(
    allFilesMeta,
    dependencies,
    manifests,
    fileContents,
    mainLanguage,
    packageJson,
    readmeFile?.content
  );

  reporter.report({
    stage: "code_map",
    status: "running",
    label: "Finding imports and building the code map",
  });
  const parsedImports = parseResolvedImports(fileContents, new Set(allFilesMeta.map((f) => f.path)));
  const graphData = buildGraphFromFiles(files, parsedImports.importGraph, rootFolder);
  reporter.report({
    stage: "code_map",
    status: "done",
    label: "Finding imports and building the code map",
    detail: `${Object.keys(fileContents).length} files scanned, ${graphData.links.length} connections found`,
  });

  reporter.report({
    stage: "tech_debt",
    status: "running",
    label: "Running tech debt checks",
  });
  const { items: techDebtItems, checksRan: techDebtChecks } = buildTechDebtItems(
    allFilesMeta,
    packageJson,
    manifests,
    fileContents,
    parsedImports
  );
  reporter.report({
    stage: "tech_debt",
    status: "done",
    label: "Running tech debt checks",
    detail: `${techDebtChecks.length} checks run, ${techDebtItems.length} findings`,
  });

  reporter.report({
    stage: "summary_prep",
    status: "running",
    label: "Writing the summary",
  });
  const artifacts = generateArtifacts(
    rootFolder,
    `local/${rootFolder}`,
    (packageJson?.description as string) || "",
    mainLanguage,
    files,
    dependencies,
    techDebtItems,
    packageJson,
    readmeFile?.content
  );
  const aiSettings = getAISettings();
  const engineLabel =
    aiSettings.provider === "repoai"
      ? "RepoAI AI"
      : aiSettings.provider === "openai"
      ? "OpenAI"
      : aiSettings.provider === "groq"
      ? "Groq"
      : "Google Gemini";
  reporter.report({
    stage: "summary_prep",
    status: "done",
    label: "Writing the summary",
    detail: engineLabel,
  });

  return {
    id: `local-${rootFolder}-${Date.now()}`,
    name: rootFolder,
    fullName: `local/${rootFolder}`,
    owner: "local",
    source: "local",
    description: (packageJson?.description as string) || "",
    language: mainLanguage,
    mainLanguage,
    totalFiles: allRaw.length,
    languages,
    languageBreakdown,
    dependencies,
    topFolders,
    extraFolderCount,
    startHere,
    mainPackages,
    hasReadme,
    files,
    graphData,
    artifacts,
    techDebtItems,
    techDebtChecks,
    packageJson,
    setupInfo,
    analyzedAt: new Date().toISOString(),
    analysisSteps: reporter.getSnapshot(),
    analysisDurationMs: reporter.getTotalDurationMs(),
  };
}

export async function fetchGitHubFileContent(repo: AnalyzedRepo, filePath: string): Promise<string> {
  const existing = repo.files.find((f) => f.path === filePath)?.content;
  if (existing) return existing;

  if (repo.source === "github") {
    const ref = repo.commitSha || repo.defaultBranch || "main";
    try {
      const res = await fetch(
        `https://raw.githubusercontent.com/${repo.owner}/${repo.name}/${ref}/${encodeGitHubPath(filePath)}`
      );
      if (res.ok) return await res.text();
    } catch {
      // ignore
    }
  }
  return `File preview unavailable for ${filePath}.`;
}
