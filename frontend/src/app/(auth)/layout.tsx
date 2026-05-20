"use client";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center overflow-auto" style={{ background: "var(--bg-base)" }}>
      {/* Radial gradient background — matches prototype auth-bg */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: [
            "radial-gradient(ellipse 70% 50% at 30% 20%, hsla(250 80% 65% / 0.18), transparent 60%)",
            "radial-gradient(ellipse 50% 40% at 80% 80%, hsla(280 70% 55% / 0.14), transparent 60%)",
          ].join(", "),
        }}
      />

      {/* Content column */}
      <div className="relative z-[1] flex w-full max-w-[420px] flex-col items-stretch gap-7" style={{ padding: "56px 24px 40px" }}>
        {/* Brand */}
        <div className="flex items-center justify-center gap-2.5">
          <div
            className="grid place-items-center font-heading font-bold text-white"
            style={{
              width: 36,
              height: 36,
              fontSize: 18,
              borderRadius: 9,
              letterSpacing: "-0.02em",
              background: "linear-gradient(135deg, var(--accent), hsl(280 80% 60%))",
            }}
          >
            N
          </div>
          <span
            className="font-heading"
            style={{ fontWeight: 600, fontSize: 17, letterSpacing: "-0.01em" }}
          >
            NexusOS
          </span>
        </div>

        {/* Page content (card) */}
        {children}

        {/* Footer */}
        <div
          className="flex items-center justify-center gap-2"
          style={{ fontSize: "11.5px", color: "var(--text-disabled)" }}
        >
          <span className="font-mono" style={{ fontSize: 11 }}>v0.9.4</span>
          <span style={{ opacity: 0.5 }}>·</span>
          <a href="#" className="transition-colors hover:text-[var(--text-primary)]" style={{ color: "var(--text-secondary)", cursor: "pointer" }}>Terms</a>
          <span style={{ opacity: 0.5 }}>·</span>
          <a href="#" className="transition-colors hover:text-[var(--text-primary)]" style={{ color: "var(--text-secondary)", cursor: "pointer" }}>Privacy</a>
          <span style={{ opacity: 0.5 }}>·</span>
          <span>Local-first by design</span>
        </div>
      </div>
    </div>
  );
}
