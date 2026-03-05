/**
 * Patches Next.js's SSR rendering pipeline to support SSRErrorBoundary.
 *
 * The patch is minimal: it replaces renderShell to delegate to
 * lib/ssr-render.js which contains all the retry logic in readable form.
 */
const fs = require("fs");
const path = require("path");

const NEXT_SERVER_DIR = path.join(
  __dirname,
  "..",
  "node_modules",
  "next",
  "dist",
);

// Relative require paths from each runtime file to the copied ssr-render.js
const REQUIRE_FROM_COMPILED = `require("../../server/ssr-render.js").renderShellWithSSRErrorBoundary`;
const REQUIRE_FROM_SERVER = `require("./ssr-render.js").renderShellWithSSRErrorBoundary`;

// --- Dev runtimes (readable variable names) ---

const DEV_RUNTIME_FILES = [
  "compiled/next-server/pages-turbo.runtime.dev.js",
  "compiled/next-server/pages.runtime.dev.js",
];

// Original renderShell in dev runtimes - we match start and end patterns
const DEV_SHELL_START =
  "renderShell=async(EnhancedApp,EnhancedComponent)=>{let EnhancedApp1,EnhancedComponent1,content=";
const DEV_RETURN_PATTERN =
  "return await function({ReactDOMServer,element,streamOptions}){return(0,tracer_.getTracer)().trace(trace_constants.AppRenderSpan.renderToReadableStream,async()=>ReactDOMServer.renderToReadableStream(element,streamOptions))}({ReactDOMServer:ReactDOMServerPages_default(),element:content})";

function buildDevPatch() {
  // The patched version extracts makeContent and doRender, then delegates
  const makeContent = [
    "let EnhancedApp1,EnhancedComponent1,content=(",
    "EnhancedApp1=EnhancedApp||App,",
    "EnhancedComponent1=EnhancedComponent||Component,",
    "ctx.err&&ErrorDebug",
    "?(0,jsx_runtime_namespaceObject.jsx)(Body,{children:(0,jsx_runtime_namespaceObject.jsx)(ErrorDebug,{})})",
    ":(0,jsx_runtime_namespaceObject.jsx)(Body,{children:(0,jsx_runtime_namespaceObject.jsx)(AppContainerWithIsomorphicFiberStructure,{children:renderPageTree(EnhancedApp1,EnhancedComponent1,{...props,router})})})",
    ");return content",
  ].join("");

  const doRender = [
    "function({ReactDOMServer,element,streamOptions})",
    "{return(0,tracer_.getTracer)().trace(trace_constants.AppRenderSpan.renderToReadableStream,",
    "async()=>ReactDOMServer.renderToReadableStream(element,streamOptions))}",
    "({ReactDOMServer:ReactDOMServerPages_default(),element:__el})",
  ].join("");

  return [
    `renderShell=async(EnhancedApp,EnhancedComponent)=>{`,
    `return ${REQUIRE_FROM_COMPILED}(`,
    `()=>{${makeContent}},`,
    `(__el)=>${doRender}`,
    `)}`,
  ].join("");
}

function patchDevRuntime(filePath) {
  let code = fs.readFileSync(filePath, "utf8");

  if (code.includes("renderShellWithSSRErrorBoundary")) {
    console.log(`  [skip] ${path.basename(filePath)} already patched`);
    return;
  }

  const shellIdx = code.indexOf(DEV_SHELL_START);
  if (shellIdx === -1) {
    console.log(
      `  [warn] ${path.basename(filePath)}: renderShell pattern not found`,
    );
    return;
  }

  const returnIdx = code.indexOf(DEV_RETURN_PATTERN, shellIdx);
  if (returnIdx === -1) {
    console.log(
      `  [warn] ${path.basename(filePath)}: return pattern not found`,
    );
    return;
  }

  const endOfReturn = returnIdx + DEV_RETURN_PATTERN.length;
  if (code[endOfReturn] !== "}") {
    console.log(
      `  [warn] ${path.basename(filePath)}: unexpected char after return: '${code[endOfReturn]}'`,
    );
    return;
  }

  const original = code.substring(shellIdx, endOfReturn + 1);
  code = code.replace(original, buildDevPatch());

  fs.writeFileSync(filePath, code);
  console.log(`  [done] ${path.basename(filePath)} patched`);
}

// --- Prod runtimes (minified variable names) ---

const PROD_RUNTIME_FILES = [
  "compiled/next-server/pages-turbo.runtime.prod.js",
  "compiled/next-server/pages.runtime.prod.js",
];

function patchProdRuntime(filePath) {
  let code = fs.readFileSync(filePath, "utf8");

  if (code.includes("renderShellWithSSRErrorBoundary")) {
    console.log(`  [skip] ${path.basename(filePath)} already patched`);
    return;
  }

  // Locate the renderToInitialFizzStream IIFE
  const fizzPattern =
    "function({ReactDOMServer:e,element:t,streamOptions:r}){return";
  const fizzIdx = code.indexOf(fizzPattern);
  if (fizzIdx === -1) {
    console.log(`  [warn] ${path.basename(filePath)}: fizz pattern not found`);
    return;
  }

  // Find renderShell declaration: "let X=async(Y,Z)=>"
  const asyncIdx = code.lastIndexOf("=async(", fizzIdx);
  const letIdx = code.lastIndexOf("let ", asyncIdx);
  if (asyncIdx - letIdx > 20) {
    console.log(`  [warn] ${path.basename(filePath)}: let too far from async`);
    return;
  }

  // Find end: "element:VAR})}""
  const elementMatch = code.substring(fizzIdx).match(/element:(\w+)\}\)\}/);
  if (!elementMatch) {
    console.log(
      `  [warn] ${path.basename(filePath)}: could not find element pattern`,
    );
    return;
  }
  const endIdx = fizzIdx + elementMatch.index + elementMatch[0].length;
  const fullOriginal = code.substring(letIdx, endIdx);

  // Parse declaration
  const declMatch = fullOriginal.match(/^let (\w+)=async\((\w+),(\w+)\)/);
  if (!declMatch) {
    console.log(
      `  [warn] ${path.basename(filePath)}: could not parse declaration`,
    );
    return;
  }
  const [, shellVar, arg1, arg2] = declMatch;

  // Extract content creation and render IIFE
  const bodyStart = fullOriginal.indexOf("{");
  const returnOffset = fullOriginal.indexOf(";return await ");
  const contentCreation = fullOriginal.substring(
    bodyStart + 1,
    returnOffset + 1,
  );
  // renderIIFE includes a trailing "}" from the arrow function body — strip it
  const renderIIFE = fullOriginal.substring(
    returnOffset + ";return await ".length,
    fullOriginal.length - 1,
  );
  const contentVar = elementMatch[1];

  const patched = [
    `let ${shellVar}=async(${arg1},${arg2})=>{`,
    `return ${REQUIRE_FROM_COMPILED}(`,
    `()=>{${contentCreation}return ${contentVar}},`,
    `(__el)=>${renderIIFE.replace(`element:${contentVar}`, "element:__el")}`,
    `)}`,
  ].join("");

  code = code.replace(fullOriginal, patched);
  fs.writeFileSync(filePath, code);
  console.log(`  [done] ${path.basename(filePath)} patched`);
}

// --- Fallback render.js ---

function patchRenderJs() {
  const filePath = path.join(NEXT_SERVER_DIR, "server", "render.js");
  if (!fs.existsSync(filePath)) {
    console.log("  [skip] render.js not found");
    return;
  }

  let code = fs.readFileSync(filePath, "utf8");

  if (code.includes("renderShellWithSSRErrorBoundary")) {
    console.log("  [skip] render.js already patched");
    return;
  }

  const pattern = `        // Always using react concurrent rendering mode with required react version 18.x
        const renderShell = async (EnhancedApp, EnhancedComponent)=>{
            const content = renderContent(EnhancedApp, EnhancedComponent);
            return await (0, _nodewebstreamshelper.renderToInitialFizzStream)({
                ReactDOMServer: _ReactDOMServerPages.default,
                element: content
            });
        };`;

  if (!code.includes(pattern)) {
    console.log("  [warn] render.js: renderShell pattern not found");
    return;
  }

  const replacement = `        // Always using react concurrent rendering mode with required react version 18.x
        const renderShell = async (EnhancedApp, EnhancedComponent)=>{
            return ${REQUIRE_FROM_SERVER}(
                () => renderContent(EnhancedApp, EnhancedComponent),
                (element) => (0, _nodewebstreamshelper.renderToInitialFizzStream)({
                    ReactDOMServer: _ReactDOMServerPages.default,
                    element
                })
            );
        };`;

  code = code.replace(pattern, replacement);
  fs.writeFileSync(filePath, code);
  console.log("  [done] render.js patched");
}

// --- Main ---

console.log("Patching Next.js for SSR Error Boundary support...\n");

// Copy ssr-render.js into Next.js dist so it's available at runtime (e.g. on Vercel)
const ssrRenderSrc = path.join(__dirname, "..", "lib", "ssr-render.js");
const ssrRenderDest = path.join(NEXT_SERVER_DIR, "server", "ssr-render.js");
fs.copyFileSync(ssrRenderSrc, ssrRenderDest);
console.log("Copied lib/ssr-render.js -> next/dist/server/ssr-render.js\n");

console.log("Dev runtimes:");
for (const file of DEV_RUNTIME_FILES) {
  const filePath = path.join(NEXT_SERVER_DIR, file);
  if (fs.existsSync(filePath)) {
    patchDevRuntime(filePath);
  } else {
    console.log(`  [skip] ${file} not found`);
  }
}

console.log("\nProd runtimes:");
for (const file of PROD_RUNTIME_FILES) {
  const filePath = path.join(NEXT_SERVER_DIR, file);
  if (fs.existsSync(filePath)) {
    patchProdRuntime(filePath);
  } else {
    console.log(`  [skip] ${file} not found`);
  }
}

console.log("\nFallback render.js:");
patchRenderJs();

console.log("\nDone!");
