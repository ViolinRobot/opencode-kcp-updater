# opencode-kcp-updater

Auto-updates `knowledge.yaml` when significant workspace changes are detected.

## What it does

Scans project files (README.md, ARCHITECTURE.md, package.json, etc.) to detect:
- Tech stack (NestJS, Next.js, Electron, Prisma, Socket.io, etc.)
- Capabilities (Voice/Video, Encryption, RBAC, Plugins, etc.)

Updates knowledge.yaml units with new triggers and intent descriptions when significant changes are detected.

## Usage

```bash
node test.js
```

## Development

```bash
npm run build
npm run typecheck
```
