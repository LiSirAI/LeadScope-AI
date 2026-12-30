"use client";

import { useState } from "react";

type Props = {
  publicKey: string;
  trackerBaseUrl: string;
};

function consentCode(granted: boolean) {
  return `// Call this only after the visitor makes a choice in your cookie banner.
window.dispatchEvent(
  new CustomEvent("leadscope:consent", {
    detail: { granted: ${granted} }
  })
);`;
}

export default function SourceSetupTools({ publicKey, trackerBaseUrl }: Props) {
  const [copied, setCopied] = useState<"tracker" | "accept" | "reject" | null>(null);
  const trackerCode = `<script src="${trackerBaseUrl}/leadscope.js" data-site-key="${publicKey}"></script>`;

  async function copy(value: string, kind: "tracker" | "accept" | "reject") {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const area = document.createElement("textarea");
        area.value = value;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.focus();
        area.select();
        const ok = document.execCommand("copy");
        area.remove();
        if (!ok) throw new Error("Copy was blocked by this browser");
      }
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 2500);
    } catch {
      setCopied(null);
      window.prompt("Copy this code:", value);
    }
  }

  return (
    <div className="source-tools">
      <section className="tracking-install" id="install-code">
        <div className="source-tool-heading">
          <div><strong>2 · INSTALL TRACKING CODE</strong><p className="fineprint">Add this script before the closing &lt;/body&gt; tag on the website you own.</p></div>
          <button type="button" className="copy-button" onClick={() => copy(trackerCode, "tracker")}>{copied === "tracker" ? "Copied ✓" : "Copy code"}</button>
        </div>
        <details className="source-code-details"><summary>Show tracking script</summary><pre>{trackerCode}</pre></details>
      </section>

      <section className="consent-setup" id="connect-consent">
        <strong>3 · CONNECT VISITOR CONSENT</strong>
        <p className="fineprint">Connect these calls to the real Accept and Reject buttons in your website&#39;s cookie/consent banner. Do not trigger acceptance automatically. Tracking remains inactive until the visitor accepts.</p>
        <div className="consent-code-card">
          <div className="source-tool-heading"><strong>When visitor clicks ACCEPT</strong><button type="button" className="copy-button" onClick={() => copy(consentCode(true), "accept")}>{copied === "accept" ? "Copied ✓" : "Copy accept code"}</button></div>
          <details className="source-code-details"><summary>Show accept code</summary><pre>{consentCode(true)}</pre></details>
        </div>
        <div className="consent-code-card">
          <div className="source-tool-heading"><strong>When visitor clicks REJECT</strong><button type="button" className="copy-button" onClick={() => copy(consentCode(false), "reject")}>{copied === "reject" ? "Copied ✓" : "Copy reject code"}</button></div>
          <details className="source-code-details"><summary>Show reject code</summary><pre>{consentCode(false)}</pre></details>
        </div>
        <p className="fineprint">If a visitor later withdraws consent, call the reject code again. Your website developer or consent-platform settings must connect these actions; copying the code alone does not install it.</p>
      </section>
    </div>
  );
}
