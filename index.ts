import type { Plugin, Hooks, PluginInput } from "@opencode-ai/plugin";
import { readFile, writeFile, readdir, stat, rename, unlink } from "fs/promises";
import { join } from "path";
import yaml from "js-yaml";

const MAX_FILE_SIZE = 1024 * 1024; // 1MB limit

const CAPABILITY_KEYWORDS = [
  { pattern: /voice|video|webrtc|livekit/i, name: "Voice/Video channels" },
  { pattern: /encryption|aes|crypto|encrypt/i, name: "End-to-end encryption" },
  { pattern: /plugin|hook|extensible/i, name: "Plugin system" },
  { pattern: /socket|websocket|realtime/i, name: "Real-time messaging" },
  { pattern: /rbac|roles|permissions/i, name: "Role-based access" },
  { pattern: /direct.?message|dm/i, name: "Direct messages" },
  { pattern: /oauth|jwt|auth/i, name: "Authentication" },
  { pattern: /audit|logging/i, name: "Audit logging" },
];

const CAPABILITY_TRIGGERS: Record<string, string[]> = {
  "Voice/Video channels": ["voice", "video", "webrtc"],
  "Plugin system": ["plugin", "extensible"],
  "Real-time messaging": ["realtime", "websocket"],
  "Role-based access": ["rbac", "roles"],
};

interface KCPUnit {
  id: string;
  path: string;
  intent: string;
  scope: string;
  audience: string[];
  triggers: string[];
}

interface KCPSnapshot {
  kcp_version: string;
  project: string;
  version: string;
  units: KCPUnit[];
}

interface WorkspaceInsight {
  techStack: Set<string>;
  capabilities: Set<string>;
  subPackages: Set<string>;
}

const WORKSPACE_ROOT = process.env.WORKSPACE_ROOT || process.cwd();
const KCP_PATH = join(WORKSPACE_ROOT, "knowledge.yaml");

const TRIGGER_MAP: Record<string, string[]> = {
  "NestJS": ["nestjs", "nest"],
  "Express": ["express", "expressjs"],
  "Prisma": ["prisma", "orm"],
  "PostgreSQL": ["postgres", "postgresql", "database", "db"],
  "Socket.io": ["socket", "websocket", "ws", "realtime"],
  "Electron": ["electron", "desktop"],
  "Next.js": ["nextjs", "next", "react"],
  "React": ["react", "jsx", "tsx"],
  "TypeScript": ["typescript", "ts"],
  "LiveKit": ["livekit", "voice", "video", "webrtc"],
  "AES-256-GCM": ["encryption", "crypto", "encrypt"],
  "Plugin system": ["plugin", "extensible", "hook"],
  "JWT": ["jwt", "auth", "authentication"],
  "RBAC": ["rbac", "roles", "permissions"],
};

const SIGNIFICANT_FILES = ["README.md", "ARCHITECTURE.md", "package.json", "PLUGINS.md"];
const WORKSPACE_FILES = ["README.md", "package.json", "workspace.json", "pnpm-workspace.yaml", "lerna.json"];

const insights = new Map<string, WorkspaceInsight>();

async function loadKCP(): Promise<KCPSnapshot | null> {
  try {
    const content = await readFile(KCP_PATH, "utf-8");
    const data = yaml.load(content) as KCPSnapshot;
    
    if (!data || typeof data.kcp_version !== "string" || !Array.isArray(data.units)) {
      console.warn("[KCP Updater] Invalid knowledge.yaml structure");
      return null;
    }
    
    for (const unit of data.units) {
      if (!unit.id || !unit.path || !unit.intent || !unit.scope || 
          !Array.isArray(unit.triggers) || !Array.isArray(unit.audience)) {
        console.warn("[KCP Updater] Invalid unit in knowledge.yaml");
        return null;
      }
    }
    
    return data;
  } catch {
    return null;
  }
}

async function saveKCP(kcp: KCPSnapshot): Promise<void> {
  const yamlContent = yaml.dump({
    kcp_version: kcp.kcp_version,
    project: kcp.project,
    version: kcp.version,
    units: kcp.units,
  }, { lineWidth: -1, noRefs: true });
  
  const tempPath = KCP_PATH + ".tmp";
  try {
    await writeFile(tempPath, yamlContent, "utf-8");
    await stat(tempPath); // Ensure write completed
    await rename(tempPath, KCP_PATH);
  } catch (err) {
    try { await unlink(tempPath); } catch {}
    throw err;
  }
}

function extractTechStack(content: string): Set<string> {
  const tech = new Set<string>();
  for (const [techName, triggers] of Object.entries(TRIGGER_MAP)) {
    for (const trigger of triggers) {
      if (content.toLowerCase().includes(trigger)) {
        tech.add(techName);
        break;
      }
    }
  }
  return tech;
}

function extractCapabilities(content: string): Set<string> {
  const caps = new Set<string>();
  for (const { pattern, name } of CAPABILITY_KEYWORDS) {
    if (pattern.test(content)) {
      caps.add(name);
    }
  }
  return caps;
}

async function safeReadFile(filePath: string): Promise<string | null> {
  try {
    const stats = await stat(filePath);
    if (stats.size > MAX_FILE_SIZE) {
      console.warn(`[KCP Updater] Skipping ${filePath}: exceeds ${MAX_FILE_SIZE} byte limit`);
      return null;
    }
    return await readFile(filePath, "utf-8");
  } catch {
    return null;
  }
}

async function discoverSubPackages(basePath: string): Promise<Set<string>> {
  const pkgs = new Set<string>();
  try {
    const entries = await readdir(basePath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const pkgPath = join(basePath, entry.name, "package.json");
        const content = await safeReadFile(pkgPath);
        if (content) {
          try {
            const pkg = JSON.parse(content);
            pkgs.add(pkg.name || entry.name);
          } catch {
            // Invalid JSON, skip
          }
        }
      }
    }
  } catch {
    // Directory doesn't exist
  }
  return pkgs;
}

function buildIntent(techStack: Set<string>, capabilities: Set<string>): string {
  const parts: string[] = [];
  if (techStack.has("NestJS")) parts.push("NestJS backend");
  else if (techStack.has("Next.js")) parts.push("Next.js frontend");
  
  if (techStack.has("Electron")) parts.push("Electron desktop app");
  if (techStack.has("Socket.io")) parts.push("Socket.io real-time");
  if (techStack.has("Prisma")) parts.push("Prisma ORM");
  if (techStack.has("PostgreSQL")) parts.push("PostgreSQL database");
  
  if (capabilities.has("Voice/Video channels")) parts.push("voice/video channels");
  if (capabilities.has("Plugin system")) parts.push("plugin system");
  if (capabilities.has("End-to-end encryption")) parts.push("AES-256-GCM encryption");
  if (capabilities.has("Direct messages")) parts.push("direct messages");
  if (capabilities.has("Authentication")) parts.push("authentication");
  if (capabilities.has("Audit logging")) parts.push("audit logging");
  
  return parts.join(" - ") || "Software project";
}

function buildTriggers(techStack: Set<string>, capabilities: Set<string>): string[] {
  const triggers = new Set<string>();
  
  for (const [tech, triggerList] of Object.entries(TRIGGER_MAP)) {
    if (techStack.has(tech)) {
      triggerList.forEach((t) => triggers.add(t));
    }
  }
  
  capabilities.forEach((cap) => {
    (CAPABILITY_TRIGGERS[cap] || []).forEach((t) => triggers.add(t));
  });
  
  return Array.from(triggers).slice(0, 10);
}

async function scanWorkspaceLevel(excludePaths: Set<string> = new Set()): Promise<WorkspaceInsight> {
  const techStackResults: Set<string>[] = [];
  const capsResults: Set<string>[] = [];

  const fileReads = WORKSPACE_FILES.map(async (file) => {
    const filePath = join(WORKSPACE_ROOT, file);
    const content = await safeReadFile(filePath);
    if (content) {
      techStackResults.push(extractTechStack(content));
      capsResults.push(extractCapabilities(content));
    }
  });
  await Promise.all(fileReads);

  const techStack = new Set<string>();
  const capabilities = new Set<string>();
  techStackResults.forEach((s) => s.forEach((t) => techStack.add(t)));
  capsResults.forEach((s) => s.forEach((c) => capabilities.add(c)));

  const rootSubPkgs = await discoverSubPackages(WORKSPACE_ROOT);
  const subPackages = new Set<string>();
  for (const p of rootSubPkgs) {
    if (!excludePaths.has(p)) {
      subPackages.add(p);
    }
  }

  return {
    techStack,
    capabilities,
    subPackages,
  };
}

function getCapabilitiesFromIntent(intent: string): Set<string> {
  const caps = new Set<string>();
  const lowerIntent = intent.toLowerCase();
  for (const { name } of CAPABILITY_KEYWORDS) {
    const lowerName = name.toLowerCase();
    if (lowerIntent.includes(lowerName.split(" ")[0])) {
      caps.add(name);
    }
  }
  return caps;
}

function detectWorkspaceChanges(kcp: KCPSnapshot, insight: WorkspaceInsight): { hasChanges: boolean; details: string[] } {
  const details: string[] = [];
  
  const existingTech = new Set<string>();
  const existingCaps = new Set<string>();
  const existingPkgs = new Set<string>();
  
  for (const unit of kcp.units) {
    for (const t of unit.triggers) {
      for (const [tech, triggers] of Object.entries(TRIGGER_MAP)) {
        if (triggers.includes(t.toLowerCase())) {
          existingTech.add(tech);
        }
      }
    }
    
    const unitCaps = getCapabilitiesFromIntent(unit.intent);
    unitCaps.forEach((c) => existingCaps.add(c));
    existingPkgs.add(unit.path);
  }

  for (const tech of insight.techStack) {
    if (!existingTech.has(tech)) {
      details.push(`New workspace tech: ${tech}`);
    }
  }
  
  for (const cap of insight.capabilities) {
    if (!existingCaps.has(cap)) {
      details.push(`New workspace capability: ${cap}`);
    }
  }
  
  for (const pkg of insight.subPackages) {
    if (!existingPkgs.has(pkg)) {
      details.push(`New workspace sub-package: ${pkg}`);
    }
  }

  return { hasChanges: details.length > 0, details };
}

function detectSignificantChanges(
  existingUnit: KCPUnit | undefined,
  insight: WorkspaceInsight
): { hasChanges: boolean; details: string[] } {
  const details: string[] = [];
  
  if (!existingUnit) {
    details.push("New unit not in KCP");
    return { hasChanges: true, details };
  }
  
  const existingTriggers = new Set(existingUnit.triggers.map((t) => t.toLowerCase()));
  const existingIntent = existingUnit.intent.toLowerCase();
  
  for (const tech of insight.techStack) {
    const techTriggers = TRIGGER_MAP[tech] || [];
    const found = techTriggers.some((t) => existingTriggers.has(t.toLowerCase()));
    if (!found) {
      details.push(`New tech detected: ${tech}`);
    }
  }
  
  for (const cap of insight.capabilities) {
    if (!existingIntent.includes(cap.toLowerCase().split(" ")[0])) {
      details.push(`New capability: ${cap}`);
    }
  }
  
  for (const pkg of insight.subPackages) {
    if (!existingIntent.includes(pkg.toLowerCase())) {
      details.push(`New sub-package: ${pkg}`);
    }
  }
  
  return { hasChanges: details.length > 0, details };
}

export const opencodeKcpUpdater: Plugin = async (_input: PluginInput): Promise<Hooks> => {
  insights.clear();
  
  console.log("[KCP Updater] Initializing...");
  
  const kcp = await loadKCP();
  if (!kcp) {
    console.log("[KCP Updater] No knowledge.yaml found, skipping");
    return {};
  }

  const excludePaths = new Set(kcp.units.map((u) => u.path));
  const workspaceInsight = await scanWorkspaceLevel(excludePaths);
  
  const workspaceChanges = detectWorkspaceChanges(kcp, workspaceInsight);
  if (workspaceChanges.hasChanges) {
    console.log("[KCP Updater] Workspace-level changes:", workspaceChanges.details.join(", "));
  }
  
  const updateQueue: { unit: KCPUnit; insight: WorkspaceInsight }[] = [];
  
  for (const unit of kcp.units) {
    const unitPath = join(WORKSPACE_ROOT, unit.path);
    
    let insight = insights.get(unit.id);
    if (!insight) {
      insight = {
        techStack: new Set(),
        capabilities: new Set(),
        subPackages: new Set(),
      };
      insights.set(unit.id, insight);
    }
    
    for (const file of SIGNIFICANT_FILES) {
      const filePath = join(unitPath, file);
      const content = await safeReadFile(filePath);
      if (content) {
        const fileTech = extractTechStack(content);
        fileTech.forEach((t) => insight!.techStack.add(t));
        
        const fileCaps = extractCapabilities(content);
        fileCaps.forEach((c) => insight!.capabilities.add(c));
      }
    }
    
    const subPkgs = await discoverSubPackages(unitPath);
    subPkgs.forEach((p) => insight!.subPackages.add(p));
    
    const changes = detectSignificantChanges(unit, insight);
    if (changes.hasChanges) {
      console.log(`[KCP Updater] Detected changes in ${unit.id}:`, changes.details.join(", "));
      updateQueue.push({ unit, insight });
    }
  }
  
  if (updateQueue.length === 0) {
    if (workspaceChanges.hasChanges) {
      console.log("[KCP Updater] No unit updates needed (workspace changes only)");
    } else {
      console.log("[KCP Updater] No significant changes detected");
    }
    return {};
  }
  
  console.log(`[KCP Updater] Updating ${updateQueue.length} units...`);
  
  for (const { unit, insight } of updateQueue) {
    unit.intent = buildIntent(insight.techStack, insight.capabilities);
    unit.triggers = buildTriggers(insight.techStack, insight.capabilities);
    
    console.log(`[KCP Updater] Updated ${unit.id}: ${unit.intent.slice(0, 60)}...`);
  }
  
  try {
    await saveKCP(kcp);
    console.log("[KCP Updater] knowledge.yaml updated successfully");
  } catch (err) {
    console.error("[KCP Updater] Failed to save knowledge.yaml:", err);
  }
  
  return {};
};

export default opencodeKcpUpdater;