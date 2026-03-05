# SSR Error Boundary POC - Technical Specification

## Overview

A proof-of-concept demonstrating an alternative error handling mechanism during Server-Side Rendering (SSR) in Next.js 16 (Pages Router). The core idea: when a component throws during SSR, catch the error and re-render the entire app with error context, allowing custom SSR error boundaries to render fallback content instead of crashing the entire page.

This is for **educational and team discussion purposes only** - not production use.

## Problem Statement

React's `<ErrorBoundary>` (class components with `componentDidCatch`/`getDerivedStateFromError`) only works during client-side rendering. During SSR, if a component throws, the entire render aborts and Next.js returns an error page. There is no mechanism to gracefully degrade a portion of the page while still rendering the rest.

## Approach

### Core Mechanism

1. **First render attempt**: Next.js renders the app normally via `renderToReadableStream`
2. **Error occurs**: A component calls `throwToParentErrorBoundary()`, which throws a special `SSRBoundaryError` containing the boundary ID of the nearest `<SSRErrorBoundary>`
3. **Catch and re-render**: The patched Next.js code catches the `SSRBoundaryError` and re-renders the entire app, wrapping the element tree with a React context provider carrying the error info
4. **Second render**: The `<SSRErrorBoundary>` whose ID matches the error reads the context, skips its children, and renders its fallback. All other components render normally
5. **If second render also fails**: Fall through to Next.js's original error handling

### Pseudo-code (Patch Logic)

```js
// lib/ssr-render.js — called by the patched Next.js renderShell
async function renderShellWithSSRErrorBoundary(makeContent, doRender) {
  try {
    return await doRender(makeContent());
  } catch (error) {
    if (error.__isSSRBoundaryError) {
      const errorInfo = {
        boundaryId: error.boundaryId,
        error: error.originalError,
      };
      const content = React.createElement(
        SSRErrorContext.Provider,
        { value: errorInfo },
        makeContent(),
      );
      return await doRender(content);
    }
    throw error;
  }
}
```

## Technical Details

### Architecture

```
┌────────────────────────────────────────────────────────────┐
│ Next.js SSR Runtime (patched)                              │
│                                                            │
│   renderShell() ──► lib/ssr-render.js                      │
│                     ├── try doRender(makeContent())        │
│                     └── catch SSRBoundaryError             │
│                         └── doRender(                      │
│                              <SSRErrorContext.Provider>    │
│                                makeContent()               │
│                              </SSRErrorContext.Provider>)  │
└────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────┐
│ React Component Tree                                    │
│                                                         │
│   <SSRErrorBoundary id="secret">                        │
│     <SSRErrorContext.Consumer>                          │
│       context matches id? → render fallback             │
│       no match?           → render children             │
│         <SSRBoundaryIdContext.Provider value="secret">  │
│           <SecretContent />                             │
│             useThrowToParentErrorBoundary()             │
│             → throws SSRBoundaryError("secret")         │
│         </SSRBoundaryIdContext.Provider>                │
│     </SSRErrorContext.Consumer>                         │
│   </SSRErrorBoundary>                                   │
└─────────────────────────────────────────────────────────┘
```

### Patch Target

**Files patched** (all via `scripts/patch-next.js` postinstall):

- `node_modules/next/dist/compiled/next-server/pages-turbo.runtime.dev.js`
- `node_modules/next/dist/compiled/next-server/pages-turbo.runtime.prod.js`
- `node_modules/next/dist/compiled/next-server/pages.runtime.dev.js`
- `node_modules/next/dist/compiled/next-server/pages.runtime.prod.js`
- `node_modules/next/dist/server/render.js` (fallback)

The patch replaces `renderShell` in each file to delegate to `lib/ssr-render.js`:

```js
renderShell = async (EnhancedApp, EnhancedComponent) => {
  return require(
    process.cwd() + "/lib/ssr-render.js",
  ).renderShellWithSSRErrorBoundary(
    () => makeContent(EnhancedApp, EnhancedComponent),
    (element) => renderToInitialFizzStream({ ReactDOMServer, element }),
  );
};
```

### Context Sharing Across Module Systems

The patch code runs via Node.js `require()`, while the app components are bundled by Turbopack. To share the same React context instance:

```js
const SSR_ERROR_CONTEXT_KEY = Symbol.for("ssr-error-boundary-context");

function getSSRErrorContext() {
  if (!globalThis[SSR_ERROR_CONTEXT_KEY]) {
    globalThis[SSR_ERROR_CONTEXT_KEY] = React.createContext(null);
  }
  return globalThis[SSR_ERROR_CONTEXT_KEY];
}
```

`Symbol.for()` returns the same symbol across module systems, guaranteeing a singleton context.

### SSR Error Boundary Library (`lib/ssr-error-boundary.tsx`)

All SSR error boundary logic lives in a single file:

#### `SSRBoundaryError` (Custom Error Class)

```ts
class SSRBoundaryError extends Error {
  __isSSRBoundaryError = true;
  boundaryId: string;
  originalError: Error;
}
```

- Only errors of this type trigger the re-render mechanism
- Regular errors pass through to Next.js's default error handling

#### `SSRBoundaryIdContext` (React Context)

```ts
const SSRBoundaryIdContext = createContext<string | null>(null);
```

- Each `<SSRErrorBoundary>` provides its `id` to descendants via this context
- Used by `useThrowToParentErrorBoundary()` to know which boundary to target

#### `<SSRErrorBoundary>` (Component)

```tsx
class SSRErrorBoundary extends React.Component<{
  id: string;
  fallback: React.ReactNode;
  children: React.ReactNode;
}> {
  // Client-side: getDerivedStateFromError catches errors normally
  // Server + Client: reads SSRErrorContext via Consumer
  //   - If context.boundaryId matches this.props.id → render fallback
  //   - Otherwise → render children (wrapped in SSRBoundaryIdContext.Provider)
}
```

#### `useThrowToParentErrorBoundary()` (Hook)

```tsx
function useThrowToParentErrorBoundary(): (message: string) => never {
  const boundaryId = useContext(SSRBoundaryIdContext);
  return (message: string) => {
    throw new SSRBoundaryError(message, boundaryId);
  };
}
```

### Render Wrapper (`lib/ssr-render.js`)

Plain JavaScript module (not bundled by Turbopack) that contains the retry logic.
Required at runtime by the patched Next.js code via `require(process.cwd() + "/lib/ssr-render.js")`.

## Demo Application

### Pages

#### `pages/index.tsx` — Landing page

- Links to `/top-secret` (client-side navigation via `<Link>`)
- Links to `/top-secret?secret=42`
- Explains what to observe

#### `pages/top-secret.tsx` — Demo page

- Uses `getServerSideProps` to read `?secret` from query string
- `<SecretContent>` throws via `useThrowToParentErrorBoundary()` if secret !== "42"
- `<SSRErrorBoundary id="secret">` wraps the secret content
- `<SecretFallback>` shows a humorous "CLASSIFIED" message

### Demo Flow

1. Visit `/` — landing page with links
2. Click `/top-secret` link — **client-side navigation**, error caught by `getDerivedStateFromError`
3. Open `/top-secret` in new tab — **SSR**, error caught by patch, fallback server-rendered
4. Visit `/top-secret?secret=42` — secret content revealed (both SSR and client)
5. View page source on steps 2-4 to compare server-rendered HTML

## File Structure

```
nextjs-ssr-error-boundary-poc/
  lib/
    ssr-error-boundary.tsx    # SSRErrorBoundary, useThrowToParentErrorBoundary, SSRBoundaryError
    ssr-render.js             # Render wrapper with retry logic (called by patch)
  scripts/
    patch-next.js             # Postinstall script that patches Next.js runtimes
  pages/
    index.tsx                 # Landing page with links
    top-secret.tsx            # Demo page with SSR error boundary
    _app.tsx                  # App wrapper (default)
    _document.tsx             # Document (default)
  package.json                # With postinstall script
  README.md                   # Explanation for team discussion
  SPEC.md                     # This file
```

## Considerations and Tradeoffs

### Performance

- The re-render approach renders the entire app tree **twice** when an error occurs
- Acceptable for error cases (which should be exceptional), not for normal flow
- Every component re-executes on the second render, including side effects in render

### Hydration

- No special hydration handling in this POC
- The server sends HTML with the fallback content
- On client-side navigation from `/`, the error boundary works via `getDerivedStateFromError` — standard React behavior, no hydration involved
- Direct navigation to `/top-secret` sends server-rendered fallback HTML; client hydration may show a mismatch warning but the fallback persists

### Limitations

- Only supports a single error boundary per render (the first one that throws wins)
- If two boundaries throw in the same render, only the first `SSRBoundaryError` is caught
- Nested boundaries: only the boundary whose ID matches will show fallback; parent boundaries render normally
- The `throwToParentErrorBoundary` function must be called during render (not in effects or callbacks)

### Patch Fragility

- The patch targets compiled JavaScript which may change between Next.js versions
- Tied to Next.js 16.1.6 specifically
- Not a sustainable approach for production — purely educational

### What This Proves

- It IS possible to have error-boundary-like behavior during SSR
- The approach of catch-and-re-render-with-context is viable
- Graceful degradation on the server is achievable without losing the rest of the page
- The same `<SSRErrorBoundary>` component works for both SSR and client-side errors
- Opens discussion about whether React/Next.js should support this natively
