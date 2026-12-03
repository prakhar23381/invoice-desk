"use client";
/**
 * The full story for reviewers, behind an info toggletip: what the app uses
 * without a key (Gemini free tier) and exactly what happens to a key they add.
 * Shown next to the first-visit prompt's title and the Settings card's title.
 */
import { Toggletip, ToggletipButton, ToggletipContent } from "@carbon/react";
import { Information } from "@carbon/icons-react";
import { useAiKeyStatus } from "./ai-key";
import styles from "./AiKeyInfo.module.scss";

export function AiKeyInfo({ align = "right-start" }: { align?: "bottom" | "right" | "right-start" | "bottom-start" }) {
  const status = useAiKeyStatus();
  const geminiModel = status?.default.models.gemini ?? "Gemini Flash";
  const claudeModel = status?.default.models.claude ?? "Claude Haiku";

  return (
    <Toggletip align={align} autoAlign className={styles.tip}>
      <ToggletipButton label="How the AI and your key are used">
        <Information size={16} />
      </ToggletipButton>
      <ToggletipContent className={styles.content}>
        <div className={styles.body}>
          <h3 className={styles.heading}>Without your own key</h3>
          <ul className={`${styles.list} ${styles.bullets}`}>
            <li>
              The app falls back to <strong>Google Gemini</strong> (<span className="mono">{geminiModel}</span>) on the{" "}
              <strong>free tier</strong>, using the app&rsquo;s own key. It costs you nothing.
            </li>
            <li>
              Free-tier limits apply: replies can take a minute or more when Google is busy, and after the daily quota runs out new invoices
              can&rsquo;t be read until it resets (midnight Pacific time). If a reading times out, the run says so and you can retry it.
            </li>
            <li>If only the summary step fails, the decision still stands and a plain template summary is used instead.</li>
            <li>
              The <strong>sample invoices</strong> reuse readings saved from real Claude Haiku runs (the run shows &ldquo;from cache&rdquo;), so
              only their short summary step calls Gemini.
            </li>
          </ul>

          <h3 className={styles.heading}>How your API key is used, exactly</h3>
          <ol className={`${styles.list} ${styles.steps}`}>
            <li>
              When you press <em>Save key</em>, it is sent once, over HTTPS, to this app&rsquo;s server.
            </li>
            <li>
              The server checks it by asking Anthropic or Google to list their models. That call is free and uses no tokens.
            </li>
            <li>
              It is encrypted (AES-256-GCM) and stored as a cookie in <strong>your browser only</strong>: page scripts can&rsquo;t read it
              (httpOnly), other sites can&rsquo;t make your browser send it (SameSite=Strict), it only goes to this app&rsquo;s API, and it expires
              after 7 days.
            </li>
            <li>
              When you start or retry a run, the server decrypts it in memory and uses it for that run&rsquo;s two AI calls: reading the invoice
              PDF and writing the reviewer summary. Claude keys use <span className="mono">{claudeModel}</span>; Gemini keys use{" "}
              <span className="mono">{geminiModel}</span>.
            </li>
            <li>
              Those calls are billed to your account: roughly 15,000 input and 3,000 output tokens per invoice, about US$0.001 on Claude Haiku.
              The invoice is sent to that provider under your account&rsquo;s terms.
            </li>
            <li>
              It is never saved in the database, written to logs, or sent back to the page; you only ever see a masked hint like{" "}
              <span className="mono">sk-ant…a1b2</span>.
            </li>
            <li>
              Sample invoices reuse their saved readings, so they only use your key for the short summary call (a few thousand tokens), unless you
              turn off &ldquo;Reuse saved AI readings&rdquo; in Settings.
            </li>
            <li>
              <em>Remove key</em> in Settings deletes the cookie at once; new runs fall back to the Gemini free tier.
            </li>
          </ol>
        </div>
      </ToggletipContent>
    </Toggletip>
  );
}
