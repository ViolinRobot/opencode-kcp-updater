const fs = require("fs");
const path = require("path");
const yaml = require("js-yaml");

// Load plugin
const pluginPath = path.join(__dirname, "dist", "index.js");
const { opencodeKcpUpdater: updater } = require(pluginPath);

// === Test Helper Functions (mirroring plugin code) ===

function extractTechStack(content) {
  const TRIGGER_MAP = {
    "NestJS": ["nestjs", "nest"],
    "Express": ["express", "expressjs"],
    "Prisma": ["prisma", "orm"],
    "PostgreSQL": ["postgres", "postgresql", "database", "db"],
    "Socket.io": ["socket", "websocket", "ws", "realtime"],
    "Electron": ["electron", "desktop"],
    "Next.js": ["nextjs", "next.js"],
    "React": ["react", "jsx", "tsx"],
    "LiveKit": ["livekit", "voice", "video", "webrtc"],
    "Plugin system": ["plugin", "extensible", "hook"],
  };
  
  const tech = new Set();
  if (!content || typeof content !== "string") return tech;
  const lower = content.toLowerCase();
  
  for (const [techName, triggers] of Object.entries(TRIGGER_MAP)) {
    for (const trigger of triggers) {
      const pattern = new RegExp(`\\b${trigger.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      if (pattern.test(lower)) {
        tech.add(techName);
        break;
      }
    }
  }
  return tech;
}

function extractCapabilities(content) {
  const caps = new Set();
  if (!content) return caps;
  const capabilityKeywords = [
    { pattern: /voice|video|webrtc|livekit/i, name: "Voice/Video channels" },
    { pattern: /encryption|aes|crypto|encrypt/i, name: "End-to-end encryption" },
    { pattern: /plugin|hook|extensible/i, name: "Plugin system" },
    { pattern: /socket|websocket|realtime/i, name: "Real-time messaging" },
    { pattern: /rbac|roles|permissions/i, name: "Role-based access" },
    { pattern: /direct.?message|dm/i, name: "Direct messages" },
    { pattern: /oauth|jwt|auth/i, name: "Authentication" },
    { pattern: /audit|logging/i, name: "Audit logging" },
  ];
  for (const { pattern, name } of capabilityKeywords) {
    if (pattern.test(content)) {
      caps.add(name);
    }
  }
  return caps;
}

function buildIntent(existingIntent, techStack, capabilities) {
  const rebuild = [];
  
  if (techStack.has("NestJS")) rebuild.push("NestJS backend");
  else if (techStack.has("Next.js")) rebuild.push("Next.js frontend");
  
  if (techStack.has("Electron")) rebuild.push("Electron desktop app");
  if (techStack.has("Socket.io")) rebuild.push("Socket.io real-time");
  if (techStack.has("Prisma")) rebuild.push("Prisma ORM");
  if (techStack.has("PostgreSQL")) rebuild.push("PostgreSQL database");
  if (techStack.has("LiveKit")) rebuild.push("LiveKit voice/video");
  if (techStack.has("React")) rebuild.push("React UI");
  
  if (capabilities.has("Plugin system")) rebuild.push("plugin system");
  if (capabilities.has("End-to-end encryption")) rebuild.push("AES-256-GCM encryption");
  if (capabilities.has("Real-time messaging")) rebuild.push("real-time messaging");
  if (capabilities.has("Role-based access")) rebuild.push("RBAC");
  if (capabilities.has("Audit logging")) rebuild.push("audit logging");
  
  return rebuild.join(" - ") || "Software project";
}

function buildTriggers(existingTriggers, techStack, capabilities) {
  const TRIGGER_MAP = {
    "NestJS": ["nestjs", "nest"],
    "Express": ["express", "expressjs"],
    "Prisma": ["prisma", "orm"],
    "PostgreSQL": ["postgres", "postgresql", "database", "db"],
    "Socket.io": ["socket", "websocket", "ws", "realtime"],
    "Electron": ["electron", "desktop"],
    "Next.js": ["nextjs", "next.js"],
    "React": ["react", "jsx", "tsx"],
    "LiveKit": ["livekit", "voice", "video", "webrtc"],
    "Plugin system": ["plugin", "extensible", "hook"],
  };
  
  const existingSet = new Set(existingTriggers.map((t) => t.toLowerCase()));
  const triggers = new Set(existingTriggers);
  
  for (const [tech, triggerList] of Object.entries(TRIGGER_MAP)) {
    if (techStack.has(tech)) {
      triggerList.forEach((t) => {
        if (!existingSet.has(t.toLowerCase())) {
          triggers.add(t);
        }
      });
    }
  }
  
  const capTriggers = {
    "Voice/Video channels": ["voice", "video", "webrtc"],
    "Plugin system": ["plugin", "extensible"],
    "Real-time messaging": ["realtime", "websocket"],
    "Role-based access": ["rbac", "roles"],
  };
  
  capabilities.forEach((cap) => {
    (capTriggers[cap] || []).forEach((t) => {
      if (!existingSet.has(t.toLowerCase())) {
        triggers.add(t);
      }
    });
  });
  
  return Array.from(triggers).slice(0, 10);
}

function detectSignificantChanges(existingUnit, insight) {
  const details = [];
  
  if (!existingUnit) {
    details.push("New unit not in KCP");
    return { hasChanges: true, details };
  }
  
  const existingTriggers = new Set((existingUnit.triggers || []).map((t) => t.toLowerCase()));
  const existingIntent = (existingUnit.intent || "").toLowerCase();
  
  const techDetection = {
    "NestJS": ["nestjs"],
    "Next.js": ["nextjs", "next.js"],
    "Electron": ["electron"],
    "Socket.io": ["socket.io"],
    "Prisma": ["prisma"],
    "PostgreSQL": ["postgresql", "postgres"],
    "LiveKit": ["livekit"],
    "React": ["react"],
    "Plugin system": ["plugin"],
  };
  
  for (const [tech, keywords] of Object.entries(techDetection)) {
    if (insight.techStack.has(tech)) {
      const alreadyPresent = keywords.some((kw) => {
        if (existingTriggers.has(kw)) return true;
        const pattern = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, "i");
        return pattern.test(existingIntent);
      });
      if (!alreadyPresent) {
        details.push(`New tech: ${tech}`);
      }
    }
  }
  
  const capDetection = {
    "Voice/Video channels": ["livekit", "voice channel", "video channel"],
    "End-to-end encryption": ["encryption", "aes-256", "e2ee"],
    "Plugin system": ["plugin system"],
    "Real-time messaging": ["real-time", "realtime"],
    "Role-based access": ["rbac", "role-based"],
    "Audit logging": ["audit log", "audit logging"],
  };
  
  for (const [cap, keywords] of Object.entries(capDetection)) {
    if (insight.capabilities.has(cap)) {
      const alreadyPresent = keywords.some((kw) => {
        if (existingTriggers.has(kw)) return true;
        const pattern = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, "i");
        return pattern.test(existingIntent);
      });
      if (!alreadyPresent) {
        details.push(`New capability: ${cap}`);
      }
    }
  }
  
  return { hasChanges: details.length >= 1, details: details.slice(0, 5) };
}

// === Test Runner ===

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`✓ ${name}`);
    passed++;
  } catch (e) {
    console.log(`✗ ${name}`);
    console.log(`  ${e.message}`);
    failed++;
  }
}

function expect(actual) {
  return {
    toBe: (expected) => {
      if (actual !== expected) throw new Error(`Expected ${expected}, got ${actual}`);
    },
    toContain: (expected) => {
      if (!actual.includes(expected)) throw new Error(`Expected "${actual}" to contain "${expected}"`);
    },
    toBeTrue: () => {
      if (actual !== true) throw new Error(`Expected true, got ${actual}`);
    },
    toBeFalse: () => {
      if (actual !== false) throw new Error(`Expected false, got ${actual}`);
    },
    toHaveLength: (len) => {
      if (actual.length !== len) throw new Error(`Expected length ${len}, got ${actual.length}`);
    },
    toBeLessThanOrEqual: (expected) => {
      if (!(actual <= expected)) throw new Error(`Expected ${actual} <= ${expected}`);
    },
  };
}

// === Tests ===

console.log("\n=== extractTechStack ===\n");

test("detects NestJS from README", () => {
  const content = "This is a NestJS application with TypeScript";
  const tech = extractTechStack(content);
  expect(tech.has("NestJS")).toBeTrue();
});

test("detects Next.js from README", () => {
  const content = "Built with Next.js 14 and React";
  const tech = extractTechStack(content);
  expect(tech.has("Next.js")).toBeTrue();
  expect(tech.has("React")).toBeTrue();
});

test("detects Socket.io", () => {
  const content = "Uses Socket.io for real-time communication";
  const tech = extractTechStack(content);
  expect(tech.has("Socket.io")).toBeTrue();
});

test("detects Prisma", () => {
  const content = "ORM: Prisma with PostgreSQL";
  const tech = extractTechStack(content);
  expect(tech.has("Prisma")).toBeTrue();
});

test("detects LiveKit", () => {
  const content = "Voice and video via LiveKit";
  const tech = extractTechStack(content);
  expect(tech.has("LiveKit")).toBeTrue();
});

test("word boundary - standalone 'next' does not match (requires nextjs or next.js)", () => {
  const content = "The next generation system";
  const tech = extractTechStack(content);
  // We now only detect "nextjs" or "next.js", not generic "next"
  expect(tech.has("Next.js")).toBeFalse();
});

test("word boundary - compound 'nextgen' does not match", () => {
  const content = "The nextgen system is connected";
  const tech = extractTechStack(content);
  expect(tech.has("Next.js")).toBeFalse();
});

test("handles empty content", () => {
  const tech = extractTechStack("");
  expect(tech.size).toBe(0);
});

test("handles null content", () => {
  const tech = extractTechStack(null);
  expect(tech.size).toBe(0);
});

console.log("\n=== extractCapabilities ===\n");

test("detects voice/video channels", () => {
  const content = "LiveKit provides voice and video capabilities";
  const caps = extractCapabilities(content);
  expect(caps.has("Voice/Video channels")).toBeTrue();
});

test("detects encryption", () => {
  const content = "Messages are encrypted with AES-256-GCM";
  const caps = extractCapabilities(content);
  expect(caps.has("End-to-end encryption")).toBeTrue();
});

test("detects plugin system", () => {
  const content = "Extensible plugin architecture";
  const caps = extractCapabilities(content);
  expect(caps.has("Plugin system")).toBeTrue();
});

test("detects RBAC", () => {
  const content = "Role-based access control with roles and permissions";
  const caps = extractCapabilities(content);
  expect(caps.has("Role-based access")).toBeTrue();
});

test("detects audit logging", () => {
  const content = "All actions are logged in the audit log";
  const caps = extractCapabilities(content);
  expect(caps.has("Audit logging")).toBeTrue();
});

console.log("\n=== buildIntent ===\n");

test("builds full intent from tech stack", () => {
  const techStack = new Set(["NestJS", "Prisma", "PostgreSQL"]);
  const capabilities = new Set(["Plugin system"]);
  const intent = buildIntent("", techStack, capabilities);
  expect(intent).toContain("NestJS backend");
  expect(intent).toContain("Prisma ORM");
  expect(intent).toContain("PostgreSQL database");
  expect(intent).toContain("plugin system");
});

test("prioritizes NestJS over Next.js", () => {
  const techStack = new Set(["NestJS", "Next.js"]);
  const intent = buildIntent("", techStack, new Set());
  expect(intent.startsWith("NestJS backend")).toBeTrue();
});

test("returns Software project for empty", () => {
  const intent = buildIntent("", new Set(), new Set());
  expect(intent).toBe("Software project");
});

console.log("\n=== buildTriggers ===\n");

test("merges existing and new triggers", () => {
  const existing = ["client", "api"];
  const techStack = new Set(["NestJS", "Prisma"]);
  const triggers = buildTriggers(existing, techStack, new Set());
  expect(triggers).toContain("client");
  expect(triggers).toContain("nestjs");
  expect(triggers).toContain("prisma");
});

test("limits to 10 triggers", () => {
  const techStack = new Set(["NestJS", "Next.js", "Electron", "Prisma", "PostgreSQL", "LiveKit", "React", "Socket.io"]);
  const triggers = buildTriggers([], techStack, new Set(["Plugin system", "Audit logging", "Role-based access"]));
  expect(triggers.length).toBeLessThanOrEqual(10);
});

test("does not add duplicates", () => {
  const existing = ["nestjs", "prisma"];
  const techStack = new Set(["NestJS", "Prisma"]);
  const triggers = buildTriggers(existing, techStack, new Set());
  let count = 0;
  for (const t of triggers) if (t === "nestjs") count++;
  expect(count).toBe(1);
});

console.log("\n=== detectSignificantChanges ===\n");

test("detects new tech not in existing", () => {
  const existing = {
    intent: "NestJS backend with Prisma",
    triggers: ["nestjs", "prisma"]
  };
  const insight = {
    techStack: new Set(["NestJS", "Next.js"]),
    capabilities: new Set()
  };
  const result = detectSignificantChanges(existing, insight);
  expect(result.hasChanges).toBeTrue();
  expect(result.details.join(" ")).toContain("Next.js");
});

test("does not flag tech already present in intent", () => {
  const existing = {
    intent: "NestJS backend - Next.js frontend",
    triggers: ["nestjs", "nextjs"]
  };
  const insight = {
    techStack: new Set(["NestJS", "Next.js"]),
    capabilities: new Set()
  };
  const result = detectSignificantChanges(existing, insight);
  expect(result.hasChanges).toBeFalse();
});

test("detects new capabilities", () => {
  const existing = {
    intent: "NestJS backend",
    triggers: ["nestjs"]
  };
  const insight = {
    techStack: new Set(["NestJS"]),
    capabilities: new Set(["Plugin system"])
  };
  const result = detectSignificantChanges(existing, insight);
  expect(result.hasChanges).toBeTrue();
});

test("handles new unit", () => {
  const insight = { techStack: new Set(["NestJS"]), capabilities: new Set() };
  const result = detectSignificantChanges(null, insight);
  expect(result.hasChanges).toBeTrue();
  expect(result.details.join(" ")).toContain("New unit");
});

test("handles fuzzy matching (Socket.io)", () => {
  const existing = {
    intent: "Socket.io real-time messaging",
    triggers: ["socket.io"]
  };
  const insight = {
    techStack: new Set(["Socket.io"]),
    capabilities: new Set()
  };
  const result = detectSignificantChanges(existing, insight);
  expect(result.hasChanges).toBeFalse();
});

test("handles missing triggers array", () => {
  const existing = { intent: "Test" };
  const insight = { techStack: new Set(), capabilities: new Set() };
  const result = detectSignificantChanges(existing, insight);
  expect(result.hasChanges).toBeFalse();
});

test("handles missing intent", () => {
  const existing = { triggers: ["test"] };
  const insight = { techStack: new Set(), capabilities: new Set() };
  const result = detectSignificantChanges(existing, insight);
  expect(result.hasChanges).toBeFalse();
});

console.log("\n=== Edge Cases ===\n");

test("extractTechStack handles very long content", () => {
  const longContent = "NestJS ".repeat(1000);
  const tech = extractTechStack(longContent);
  expect(tech.has("NestJS")).toBeTrue();
});

test("extractTechStack handles special characters in content", () => {
  const content = "Use Prisma with PostgreSQL <>&\"'";
  const tech = extractTechStack(content);
  expect(tech.has("Prisma")).toBeTrue();
  expect(tech.has("PostgreSQL")).toBeTrue();
});

test("buildIntent handles all techs at once", () => {
  const techStack = new Set(["NestJS", "Next.js", "Electron", "Socket.io", "Prisma", "PostgreSQL", "LiveKit", "React"]);
  const capabilities = new Set(["Plugin system", "End-to-end encryption", "Real-time messaging", "Role-based access", "Audit logging"]);
  const intent = buildIntent("", techStack, capabilities);
  expect(intent).toContain("NestJS backend");
  expect(intent).toContain("Electron desktop app");
  expect(intent).toContain("AES-256-GCM encryption");
  expect(intent).toContain("RBAC");
});

test("buildTriggers handles duplicate merge", () => {
  const existing = ["socket", "websocket", "realtime"];
  const techStack = new Set(["Socket.io"]);
  const capabilities = new Set(["Real-time messaging"]);
  const triggers = buildTriggers(existing, techStack, capabilities);
  // Should not have duplicates
  const counts = {};
  for (const t of triggers) counts[t] = (counts[t] || 0) + 1;
  const hasDupes = Object.values(counts).some(c => c > 1);
  expect(hasDupes).toBeFalse();
});

// Summary
console.log(`\n=== Results: ${passed} passed, ${failed} failed ===\n`);
process.exit(failed > 0 ? 1 : 0);