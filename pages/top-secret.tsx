import Head from "next/head";
import Link from "next/link";
import { GetServerSideProps } from "next";
import {
  SSRErrorBoundary,
  useThrowToParentErrorBoundary,
} from "@/lib/ssr-error-boundary";

function SecretContent({ secret }: { secret: string | null }) {
  const throwToParentErrorBoundary = useThrowToParentErrorBoundary();

  if (secret !== "42") {
    throwToParentErrorBoundary(
      "Access denied: the secret content is not for unauthorized eyes!",
    );
  }

  return (
    <div
      style={{
        padding: "2rem",
        background: "#1a1a2e",
        borderRadius: "12px",
        color: "#e94560",
        border: "2px solid #e94560",
      }}
    >
      <h2>TOP SECRET</h2>
      <p>
        The answer to life, the universe, and everything is...{" "}
        <strong>42</strong>. You already knew that though, didn&apos;t you?
      </p>
    </div>
  );
}

function SecretFallback() {
  return (
    <div
      style={{
        padding: "2rem",
        background: "#fff3cd",
        borderRadius: "12px",
        color: "#856404",
        border: "2px dashed #856404",
        textAlign: "center",
      }}
    >
      <h2>CLASSIFIED</h2>
      <p>This content has been sealed by the Bureau of Server-Side Secrets.</p>
      <p>
        <em>
          Hint: the URL might need a little something extra... perhaps a secret
          parameter?
        </em>
      </p>
    </div>
  );
}

function LaunchCodes() {
  const throwToParentErrorBoundary = useThrowToParentErrorBoundary();
  throwToParentErrorBoundary("Launch codes are never transmitted over HTTP!");

  return <p>The launch codes are: ████████</p>;
}

function LaunchCodesFallback() {
  return (
    <div
      style={{
        padding: "2rem",
        background: "#f8d7da",
        borderRadius: "12px",
        color: "#721c24",
        border: "2px dashed #721c24",
        textAlign: "center",
      }}
    >
      <h2>REDACTED</h2>
      <p>launch codes cannot be displayed on a web page. Nice try.</p>
    </div>
  );
}

interface TopSecretProps {
  secret: string | null;
}

export const getServerSideProps: GetServerSideProps<TopSecretProps> = async (
  context,
) => {
  return {
    props: {
      secret: (context.query.secret as string) || null,
    },
  };
};

export default function TopSecret({ secret }: TopSecretProps) {
  return (
    <>
      <Head>
        <title>Top Secret - SSR Error Boundary POC</title>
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
        <p>
          <Link href="/">&larr; Back to home</Link>
        </p>

        <h1>Top Secret Page</h1>
        <p>
          This page demonstrates the SSR error boundary. The content below is
          wrapped in an <code>&lt;SSRErrorBoundary&gt;</code>.
        </p>

        <div style={{ margin: "2rem 0", display: "flex", flexDirection: "column", gap: "1rem" }}>
          <SSRErrorBoundary id="secret" fallback={<SecretFallback />}>
            <SecretContent secret={secret} />
          </SSRErrorBoundary>

          <SSRErrorBoundary id="launch-codes" fallback={<LaunchCodesFallback />}>
            <LaunchCodes />
          </SSRErrorBoundary>
        </div>

        <p style={{ color: "#666" }}>
          This paragraph renders normally regardless of whether the components
          above threw errors. Both boundaries are caught independently during SSR.
          View the page source to confirm everything was server-rendered.
        </p>
      </div>
    </>
  );
}
