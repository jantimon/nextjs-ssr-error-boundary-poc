# SSR Error Boundary POC

A proof-of-concept showing how React error boundaries could work during
Server-Side Rendering in Next.js (Pages Router).

## The Problem

React's `<ErrorBoundary>` only works on the client. During SSR, if any component
throws, the **entire page** fails and Next.js returns an error page. There's no
way to gracefully degrade just a portion of the page.

## The Idea

When a component throws during SSR:

1. **Catch** the error in Next.js's rendering pipeline
2. **Re-render** the entire app with error context (via React context)
3. The matching `<SSRErrorBoundary>` reads the context and renders its **fallback**
   instead of its children
4. The rest of the page renders normally

```
First render:                    Second render (after catch):
+------------------+            +------------------+
| Page             |            | Page             |
|  +------------+  |            |  +------------+  |
|  | Boundary   |  |            |  | Boundary   |  |
|  |  +------+  |  |            |  | [FALLBACK] |  |
|  |  | BOOM |  |  |  catch ->  |  +------------+  |
|  |  +------+  |  |  retry     |                  |
|  +------------+  |            | Footer (OK)      |
| Footer (lost)    |            +------------------+
+------ X ---------+
```

## How It Works

### 1. The Render Wrapper (`lib/ssr-render.js`)

A clean, readable module that wraps Next.js's `renderShell` function. On error,
it wraps the element with a React context provider and re-renders:

```js
async function renderShellWithSSRErrorBoundary(makeContent, doRender) {
  try {
    return await doRender(makeContent());
  } catch (error) {
    if (error && error.__isSSRBoundaryError) {
      const content = React.createElement(
        SSRErrorContext.Provider,
        { value: { boundaryId: error.boundaryId, error: error.originalError } },
        makeContent(),
      );
      return await doRender(content);
    }
    throw error;
  }
}
```

### 2. The Patch (`scripts/patch-next.js`)

A postinstall script that patches Next.js's compiled runtimes to delegate
`renderShell` to `lib/ssr-render.js`. The patch itself is minimal — just a
one-liner that calls `require(process.cwd()+"/lib/ssr-render.js")`.

### 3. The Library (`lib/ssr-error-boundary.tsx`)

- **`SSRErrorBoundary`** - Class component that works as:
  - On the server: reads the SSR error context and renders fallback if its `id` matches
  - On the client: a standard React error boundary (`getDerivedStateFromError`)
- **`useThrowToParentErrorBoundary()`** - Hook that returns a function to throw
  a tagged error that the patch can catch
- **`SSRBoundaryError`** - Custom error class with `__isSSRBoundaryError` marker
  and `boundaryId`

### 4. Context Sharing

The SSR error context is shared between the patch (Node.js `require`) and the app
(Turbopack bundle) via `Symbol.for("ssr-error-boundary-context")` — a singleton
key that guarantees the same React context instance across module systems.

## Demo

```bash
npm install   # Also runs the patch via postinstall
npm run dev
```

### Pages

- **`/`** — Landing page with links to the top-secret page
- **`/top-secret`** — SSR error boundary catches the error, renders fallback
- **`/top-secret?secret=42`** — Secret content is revealed

### What to observe

1. Open `/top-secret` directly in a new tab — the fallback is **server-rendered**
   (view page source to confirm)
2. Click the link from `/` — **client-side navigation**, the error boundary
   catches it on the client via `getDerivedStateFromError`
3. Compare the two: same fallback, different error handling paths (SSR vs client)

## Tradeoffs & Limitations

| Aspect              | Detail                                                           |
| ------------------- | ---------------------------------------------------------------- |
| **Performance**     | Re-renders the entire tree on error (acceptable for error cases) |
| **Single error**    | Only handles one boundary error per render (first throw wins)    |
| **Patch fragility** | Targets compiled JS specific to Next.js 16.1.6                   |
| **Hydration**       | No special handling - client may hydrate differently             |
| **Not production**  | Educational POC only - the approach patches framework internals  |

## File Structure

```
lib/
  ssr-error-boundary.tsx     # SSRErrorBoundary, useThrowToParentErrorBoundary, SSRBoundaryError
  ssr-render.js              # Render wrapper with retry logic (used by the patch)
scripts/
  patch-next.js              # Postinstall script that patches Next.js runtimes
pages/
  index.tsx                  # Landing page with links
  top-secret.tsx             # Demo page with SSR error boundary
```

## Discussion Points

1. Should React/Next.js support this natively?
2. Could Suspense boundaries + streaming solve this differently?
3. How would you handle multiple simultaneous boundary errors?
4. What are the hydration implications in a real app?
5. SSR fallback vs client-side fallback — same component, two different paths
