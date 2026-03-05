/**
 * Custom render wrapper that catches SSRBoundaryError and retries
 * with a React context provider so SSRErrorBoundary can render its fallback.
 *
 * Called from the patched Next.js renderShell function.
 *
 * @param {() => React.ReactElement} makeContent - Creates the React element tree to render
 * @param {(element: React.ReactElement) => Promise<ReadableStream>} doRender - Calls renderToReadableStream
 * @returns {Promise<ReadableStream>} The resulting stream
 */
const React = require("react");

const SSR_ERROR_CONTEXT_KEY = Symbol.for("ssr-error-boundary-context");

/**
 * Returns a singleton React context, shared across module systems via Symbol.for.
 * This ensures that both this file (loaded via Node require from the Next.js patch)
 * and ssr-error-boundary.tsx (bundled by Turbopack) use the same context instance.
 */
function getSSRErrorContext() {
  if (!globalThis[SSR_ERROR_CONTEXT_KEY]) {
    globalThis[SSR_ERROR_CONTEXT_KEY] = React.createContext(null);
  }
  return globalThis[SSR_ERROR_CONTEXT_KEY];
}

async function renderShellWithSSRErrorBoundary(makeContent, doRender) {
  try {
    return await doRender(makeContent());
  } catch (error) {
    if (error && error.__isSSRBoundaryError) {
      const errorInfo = {
        boundaryId: error.boundaryId,
        error: error.originalError,
      };
      const SSRErrorContext = getSSRErrorContext();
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

module.exports = { renderShellWithSSRErrorBoundary, getSSRErrorContext };
