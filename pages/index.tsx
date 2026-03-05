import Head from "next/head";
import Link from "next/link";

export default function Home() {
  return (
    <>
      <Head>
        <title>SSR Error Boundary POC</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div
        style={{
          maxWidth: "700px",
          margin: "2rem auto",
          fontFamily: "system-ui, sans-serif",
          padding: "0 1rem",
        }}
      >
        <h1>SSR Error Boundary POC</h1>
        <p>
          This demo shows how error boundaries can work during server-side
          rendering. Try the links below to see it in action.
        </p>

        <div
          style={{
            marginTop: "2rem",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
          }}
        >
          <Link
            href="/top-secret"
            style={{
              display: "block",
              padding: "1.5rem",
              background: "#fff3cd",
              borderRadius: "12px",
              color: "#856404",
              border: "2px dashed #856404",
              textDecoration: "none",
            }}
          >
            <strong>/top-secret</strong>
            <br />
            <span style={{ fontSize: "0.9rem" }}>
              Visit without the secret &mdash; the SSR error boundary catches
              the error and renders a fallback. Click this link to test
              client-side navigation (no SSR).
            </span>
          </Link>

          <Link
            href="/top-secret?secret=42"
            style={{
              display: "block",
              padding: "1.5rem",
              background: "#1a1a2e",
              borderRadius: "12px",
              color: "#e94560",
              border: "2px solid #e94560",
              textDecoration: "none",
            }}
          >
            <strong>/top-secret?secret=42</strong>
            <br />
            <span style={{ fontSize: "0.9rem" }}>
              Visit with the secret &mdash; the content renders normally.
            </span>
          </Link>
        </div>

        <div
          style={{
            marginTop: "2rem",
            padding: "1rem",
            background: "#f0f0f0",
            color: "#333",
            borderRadius: "8px",
            fontSize: "0.9rem",
          }}
        >
          <strong>What to observe:</strong>
          <ul style={{ marginTop: "0.5rem", paddingLeft: "1.5rem" }}>
            <li>
              Open <code>/top-secret</code> directly in a new tab &mdash; the
              fallback is server-rendered (view source to confirm)
            </li>
            <li>
              Click the link above &mdash; client-side navigation, the error
              boundary catches it on the client
            </li>
            <li>
              Compare the two: same fallback, different error handling paths
            </li>
          </ul>
        </div>
      </div>
    </>
  );
}
