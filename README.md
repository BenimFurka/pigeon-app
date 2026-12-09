# Pigeon App

![License](https://img.shields.io/badge/license-GPL--3.0-blue.svg)
![Version](https://img.shields.io/badge/version-1.8.1-green.svg)
![Node](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)
![Rust](https://img.shields.io/badge/rust-1.71%2B-orange.svg)
![Svelte](https://img.shields.io/badge/svelte-4.0%2B-red.svg)
![TypeScript](https://img.shields.io/badge/typescript-5.0%2B-blue.svg)
![Tauri](https://img.shields.io/badge/tauri-2.0%2B-00c8a0.svg)

Fast and secure messenger for communication built with modern web technologies.

## Overview

Pigeon App is a cross-platform messaging client: a SvelteKit static web build, plus a Tauri 2 desktop and Android app. Shared client-side code (config, i18n schema and helpers) lives in the `@pigeon/shared` package, vendored at [vendor/pigeon-shared](vendor/pigeon-shared) and pulled in as a `file:` dependency.

## Features

- **Cross-platform**: Web interface (SvelteKit) + desktop/Android apps (Tauri 2)
- **Real-time messaging**: WebSocket-based chats and messages, with typing indicators, presence and read receipts
- **Rich message editor**: CodeMirror-based live Markdown preview, mentions, tables and KaTeX math
- **Media**: File attachments (up to 10MB), media viewer, emoji and GIF pickers
- **Secure authentication**: JWT-based authentication system
- **Type-safe**: Full TypeScript implementation

## Technology Stack

### Frontend
- **SvelteKit 2 / Svelte 4** - Web framework (static adapter)
- **TypeScript 5** - Type-safe JavaScript
- **Vite 5** - Build tool and dev server
- **Lucide Svelte** - Icon library
- **@tanstack/svelte-query** - Data fetching and caching
- **CodeMirror 6** (`codemirror-markdown-hybrid`) - Markdown editor with live preview
- **KaTeX** via `rehype-katex` / `remark-gfm` - Math and extended Markdown rendering
- **svelte-i18n** - Internationalization
- **DOMPurify**, **highlight.js**, **idb-keyval** - Sanitization, syntax highlighting and media caching

### Shared
- **@pigeon/shared** - Client config, i18n schema and server URL helpers, vendored in `vendor/pigeon-shared` (synced with `scripts/sync-shared.sh`)

### Backend (Desktop)
- **Tauri 2** - Rust-based desktop/Android app framework
- **Rust** - Systems programming language
- **tokio** - Async runtime
- **reqwest** - HTTP client
- **tokio-tungstenite** - WebSocket client
- **Local Tauri plugins** - `plugins/gallery` (Android gallery picker) and `plugins/keyboard` (Android keyboard height), plus `tauri-plugin-fs` and `tauri-plugin-log`

### Development Tools
- **ESLint** / **Prettier** - Code linting and formatting
- **Vitest** - Unit tests (`npm run test`), **svelte-check** - Type checking

## Project Structure

```
pigeon-app/
├── src/                   # Frontend source code
│   ├── lib/               # Utility libraries and components
│   │   ├── components/    # Svelte components
│   │   │   ├── editor/    # Message editor components
│   │   │   ├── forms/     # Form components and modals (incl. settings sections)
│   │   │   ├── icons/     # Icon components
│   │   │   ├── layout/    # Layout components
│   │   │   ├── media/     # Media pickers and media components
│   │   │   ├── menus/     # Menu components
│   │   │   ├── navigation/# Navigation components
│   │   │   ├── overlays/  # Overlay components
│   │   │   └── shared/    # Shared components
│   │   ├── editor/        # Markdown editor extensions (live preview, mentions, tables)
│   │   ├── i18n/          # Internationalization (en/ru translation files)
│   │   ├── queries/       # TanStack Query data-fetching functions
│   │   ├── services/      # Service layer (e.g. message sending)
│   │   ├── stores/        # Svelte stores
│   │   ├── theme(s)/      # Theme definitions and theme engine
│   │   ├── transitions/   # Svelte transitions
│   │   ├── types/         # TypeScript types
│   │   ├── utils/         # Utility helpers
│   │   ├── api.ts         # REST API client
│   │   ├── config.ts      # Client config setup (server seeding, app version)
│   │   └── ws-service.ts  # WebSocket service
│   ├── routes/            # Svelte routes (chat view, public profile pages)
│   ├── styles/            # Global styles (base, components, markdown)
│   ├── app.html           # Svelte app.html
│   └── app.d.ts           # Svelte app.d.ts
├── src-tauri/             # Desktop/Android app source code
│   ├── src/
│   │   ├── lib.rs         # Main library (HTTP/WebSocket bridge commands)
│   │   ├── main.rs        # Application entry point
│   │   └── websocket.rs   # WebSocket implementation
│   ├── capabilities/      # Tauri capabilities
│   ├── gen/               # Generated schemas
│   ├── icons/             # Application icons
│   ├── Cargo.toml         # Rust dependencies
│   └── tauri.conf.json    # Tauri configuration
├── plugins/               # Local Tauri plugins (gallery, keyboard)
├── vendor/pigeon-shared/  # Vendored @pigeon/shared package
├── scripts/               # i18n check and shared-package sync scripts
├── .github/workflows/     # CI release workflows
├── static/                # Static assets
│   ├── assets/            # Static assets (images, notification sound)
│   ├── favicon.png        # Application favicon
│   └── global.css         # Global styles
├── package.json           # Node.js dependencies
├── svelte.config.js       # Svelte configuration
├── tsconfig.json          # TypeScript configuration
└── vite.config.ts         # Vite configuration
```

## Getting Started

### Prerequisites

- Node.js (v18 or higher)
- Rust and Cargo (1.71 or higher, matching `rust-version` in `src-tauri/Cargo.toml`)
- No global Tauri CLI needed: `@tauri-apps/cli` is a dev dependency, use `npm run tauri ...`
- Android builds additionally need the Android SDK/NDK and JDK 17 (see [.github/workflows/release.yml](.github/workflows/release.yml))

### Installation

1. Clone the repository:
```bash
git clone https://github.com/BenimFurka/pigeon-app.git
cd pigeon-app
```

2. Install dependencies:
```bash
npm install
```

### Development

#### Web Development
```bash
npm run dev
```

#### Desktop Development
```bash
npm run tauri dev
```

#### Android Development
```bash
npm run android:init   # once, generates the Android project
npm run android:dev
```

### Building

#### Web Build
```bash
npm run build
```

#### Desktop Build
```bash
npm run tauri build
```

#### Android Build (APK)
```bash
npm run android:build
```

## Configuration

The application uses a configuration system that can be customized:

- **Server Configuration**: Host, port, and API settings
  > NOTE: The server configuration is not public. It's private and used for development purposes.
  > Server profiles can be managed in Settings -> Configuration -> Servers (add/remove/switch, JSON import/export).
  > At build time, default server profiles can be seeded via the `VITE_SERVERS` env variable - a JSON array like
  > `[{"name":"Main","host":"1.2.3.4","port":7443,"secure":true},{"name":"Backup","host":"5.6.7.8","port":7443,"secure":true}]`.
  > Legacy single-server variables `VITE_DEFAULT_SERVER_HOST/SECURE/PORT` are still supported as a fallback.

- **WebSocket Settings**: Reconnection delay and other WebSocket options
- **App Settings**: Default language, time format, notifications, experimental flags and the (read-only) app version

The client config itself is created in [src/lib/config.ts](src/lib/config.ts) on top of `@pigeon/shared` ([vendor/pigeon-shared/src/config.ts](vendor/pigeon-shared/src/config.ts)) and is persisted to `localStorage` under the `app-config` key. Run `./scripts/sync-shared.sh` to pull the latest shared package into `vendor/`.

## Development Scripts

```bash
# Development
npm run dev              # Start web development server
npm run tauri dev        # Start desktop development
npm run android:dev      # Start Android development

# Building
npm run build            # Build for web
npm run build:tauri      # Web build with TAURI_BUILD=true (used by beforeBuildCommand)
npm run tauri build      # Build desktop application
npm run android:init     # Generate the Android project (once)
npm run android:build    # Build Android APK

# Code Quality
npm run lint             # Run ESLint
npm run lint:fix         # Fix linting issues
npm run check            # Run Svelte type checking
npm run check:watch      # Watch mode for type checking

# Preparation
npm run prepare          # Sync SvelteKit
```

## License

This project is licensed under the GPL-v3.0 License.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Submit a pull request

> Thank you for using Pigeon App!
