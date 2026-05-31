"use client";

import type { FormEvent, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { topicUrl } from "@/lib/hashscan";
import {
  ArrowUpRight,
  BadgeCheck,
  BanknoteArrowUp,
  CircleAlert,
  Coins,
  FileText,
  Network,
  RadioTower,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  WalletCards
} from "lucide-react";

type SetupResponse = {
  ready: boolean;
  chatReady: boolean;
  network: string;
  missing: string[];
  chatMissing: string[];
  auditTopicId: string;
  receiptTokenId: string;
  demoPrompt: string;
  tools: Array<{ name: string; label: string }>;
  writeTools: Array<{ name: string; label: string }>;
};

type ToolEvent = {
  name: string;
  label: string;
  status: "requested" | "complete";
  output?: string;
};

type ChatResponse =
  | {
      ok: true;
      answer: string;
      toolEvents: ToolEvent[];
      network: string;
      auditTopicId: string;
    }
  | {
      ok: false;
      error: string;
      missing?: string[];
    };

type WorkflowResponse =
  | {
      ok: true;
      workflowId: string;
      network: string;
      recipientAccountId: string;
      amountHbar: number;
      hbarUsd: number;
      usdValue: number;
      receiptTokenId: string;
      auditTopicId: string;
      summary: string;
      steps: Array<{
        method: string;
        label: string;
        status: "complete" | "skipped";
        result: unknown;
      }>;
    }
  | {
      ok: false;
      error: string;
      missing?: string[];
    };

type Message = {
  id: string;
  role: "user" | "agent";
  text: string;
  tools?: ToolEvent[];
  state?: "loading" | "error" | "success";
};

const fallbackPrompt =
  "Check the current HBAR price, then send 1 HBAR to 0.0.123456 as a vendor payment, issue a receipt token, and write the audit record.";

export default function TreasuryConsole() {
  const [setup, setSetup] = useState<SetupResponse | null>(null);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "intro",
      role: "agent",
      text: "I can run the full enterprise flow: Pyth price check, HBAR payment, receipt token operation, and HCS audit trail. Connect testnet credentials, replace the recipient account, then approve the transaction in plain English.",
      state: "success"
    }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [workflowLoading, setWorkflowLoading] = useState(false);
  const [workflowError, setWorkflowError] = useState("");
  const [workflowForm, setWorkflowForm] = useState({
    recipientAccountId: "",
    amountHbar: "1",
    memo: "vendor service payment",
    approved: false
  });
  const [setupError, setSetupError] = useState("");
  const transcriptRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;

    async function loadSetup() {
      try {
        const response = await fetch("/api/setup", { cache: "no-store" });
        const payload = (await response.json()) as SetupResponse;
        if (active) {
          setSetup(payload);
        }
      } catch {
        if (active) {
          setSetupError("Could not read runtime setup. Start the Next.js server and retry.");
        }
      }
    }

    loadSetup();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    transcriptRef.current?.scrollTo({
      top: transcriptRef.current.scrollHeight,
      behavior: prefersReducedMotion ? "auto" : "smooth"
    });
  }, [messages]);

  async function submitMessage(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();

    const message = input.trim();
    if (!message || loading) {
      return;
    }

    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: "user",
      text: message,
      state: "success"
    };
    const agentMessage: Message = {
      id: crypto.randomUUID(),
      role: "agent",
      text: "Running treasury workflow...",
      state: "loading",
      tools: []
    };

    setMessages((current) => [...current, userMessage, agentMessage]);
    setInput("");
    setLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message })
      });
      const payload = (await response.json()) as ChatResponse;

      setMessages((current) =>
        current.map((item) => {
          if (item.id !== agentMessage.id) {
            return item;
          }

          if (!payload.ok) {
            return {
              ...item,
              text: payload.missing?.length
                ? `${payload.error} Missing: ${payload.missing.join(", ")}.`
                : payload.error,
              state: "error"
            };
          }

          return {
            ...item,
            text: payload.answer,
            tools: payload.toolEvents,
            state: "success"
          };
        })
      );
    } catch {
      setMessages((current) =>
        current.map((item) =>
          item.id === agentMessage.id
            ? {
                ...item,
                text: "The request could not reach the agent endpoint. Check the dev server logs and retry.",
                state: "error"
              }
            : item
        )
      );
    } finally {
      setLoading(false);
    }
  }

  function useDemoPrompt() {
    setInput(setup?.demoPrompt || fallbackPrompt);
  }

  async function runGuidedWorkflow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorkflowError("");
    setWorkflowLoading(true);

    try {
      const response = await fetch("/api/workflows/vendor-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientAccountId: workflowForm.recipientAccountId.trim(),
          amountHbar: Number(workflowForm.amountHbar),
          memo: workflowForm.memo.trim(),
          approved: workflowForm.approved
        })
      });
      const payload = (await response.json()) as WorkflowResponse;

      if (!payload.ok) {
        setWorkflowError(payload.missing?.length ? `${payload.error} Missing: ${payload.missing.join(", ")}.` : payload.error);
        return;
      }

      const stepTools: ToolEvent[] = payload.steps.map((step) => ({
        name: step.method,
        label: step.label,
        status: step.status === "complete" ? ("complete" as const) : ("requested" as const),
        output: summarizeStep(step.result)
      }));

      if (payload.auditTopicId) {
        stepTools.push({
          name: "hashscan_audit_topic",
          label: "Audit topic on HashScan",
          status: "complete",
          output: topicUrl(payload.network, payload.auditTopicId)
        });
      }

      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "agent",
          text: `${payload.summary}\nWorkflow: ${payload.workflowId}\nHBAR/USD: ${payload.hbarUsd.toFixed(8)}`,
          tools: stepTools,
          state: "success"
        }
      ]);
    } catch {
      setWorkflowError("The guided workflow endpoint could not be reached. Check the server logs and retry.");
    } finally {
      setWorkflowLoading(false);
    }
  }

  const network = setup?.network || "testnet";
  const auditUrl = setup?.auditTopicId ? topicUrl(network, setup.auditTopicId) : "";

  return (
    <main className="shell">
      <section className="hero-panel" aria-labelledby="product-title">
        <div className="brand-row">
          <div className="brand-mark" aria-hidden="true">
            <ShieldCheck size={24} />
          </div>
          <div>
            <p className="eyebrow">Hedera Agent Kit submission</p>
            <h1 id="product-title">HederaOps Treasury Agent</h1>
          </div>
        </div>

        <p className="hero-copy">
          A controlled treasury console that checks live Pyth pricing, executes HBAR vendor payments,
          issues receipt tokens, and writes a verifiable HCS audit trail.
        </p>

        <div className="status-grid" aria-label="Submission requirements">
          <StatusCard icon={<RadioTower />} label="Third-party plugin" value="Pyth price feeds" />
          <StatusCard icon={<WalletCards />} label="Non-query tool 1" value="transfer_hbar_tool" />
          <StatusCard icon={<ReceiptText />} label="Non-query tools 2-4" value="receipt + airdrop + HCS" />
          <StatusCard icon={<FileText />} label="Audit rail" value="HCS topic log" />
        </div>

        <div className="policy-card">
          <div className="policy-heading">
            <TerminalSquare size={18} aria-hidden="true" />
            <span>Runtime posture</span>
          </div>
          <ul>
            <li>Testnet executes approved demo flows autonomously.</li>
            <li>Mainnet uses return-bytes mode for human-in-the-loop signing.</li>
            <li>Guided workflow guarantees the bounty tool sequence without depending on chat luck.</li>
            <li>Custom controls plugin validates approval, memo, value cap, and audit payloads.</li>
          </ul>
        </div>

        <div className="setup-card" data-ready={setup?.ready ? "true" : "false"}>
          <div>
            <p className="eyebrow">Environment</p>
            <h2>{setup?.ready ? "Ready for testnet demo" : "Setup required"}</h2>
          </div>
          <SetupState setup={setup} error={setupError} />
          {auditUrl ? (
            <a className="hashscan-link" href={auditUrl} target="_blank" rel="noreferrer">
              Audit topic <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </section>

      <section className="console-panel" aria-label="Treasury agent console">
        <div className="console-header">
          <div>
            <p className="eyebrow">Live workflow</p>
            <h2>Command center</h2>
          </div>
          <div className="network-pill">
            <Network size={16} aria-hidden="true" />
            {network}
          </div>
        </div>

        <form className="guided-card" onSubmit={runGuidedWorkflow}>
          <div className="guided-heading">
            <div>
              <p className="eyebrow">Guaranteed demo path</p>
              <h3>Vendor payment workflow</h3>
            </div>
            <BanknoteArrowUp size={22} aria-hidden="true" />
          </div>
          <div className="guided-grid">
            <label>
              Recipient account
              <input
                value={workflowForm.recipientAccountId}
                onChange={(event) =>
                  setWorkflowForm((current) => ({ ...current, recipientAccountId: event.target.value }))
                }
                placeholder="0.0.xxxxx"
                inputMode="numeric"
                autoComplete="off"
                disabled={workflowLoading}
              />
            </label>
            <label>
              Amount HBAR
              <input
                value={workflowForm.amountHbar}
                onChange={(event) => setWorkflowForm((current) => ({ ...current, amountHbar: event.target.value }))}
                type="number"
                min="0.000001"
                max="50"
                step="0.000001"
                inputMode="decimal"
                disabled={workflowLoading}
              />
            </label>
            <label className="memo-field">
              Commercial memo
              <input
                value={workflowForm.memo}
                onChange={(event) => setWorkflowForm((current) => ({ ...current, memo: event.target.value }))}
                placeholder="vendor service payment"
                autoComplete="off"
                disabled={workflowLoading}
              />
            </label>
          </div>
          <div className="approval-row">
            <label>
              <input
                type="checkbox"
                checked={workflowForm.approved}
                onChange={(event) => setWorkflowForm((current) => ({ ...current, approved: event.target.checked }))}
                disabled={workflowLoading}
              />
              I approve this testnet payment
            </label>
            <button
              className="primary-button"
              type="submit"
              disabled={workflowLoading || !setup?.ready || !workflowForm.approved}
            >
              {workflowLoading ? "Running" : "Execute"}
            </button>
          </div>
          {workflowError ? (
            <div className="inline-error" role="alert">
              <CircleAlert size={16} aria-hidden="true" />
              {workflowError}
            </div>
          ) : null}
        </form>

        <div ref={transcriptRef} className="transcript" aria-live="polite">
          {messages.length === 0 ? (
            <div className="empty-state">
              <Sparkles size={28} aria-hidden="true" />
              <h3>No workflow yet</h3>
              <p>Use the demo prompt, replace the account ID, and approve when ready.</p>
            </div>
          ) : (
            messages.map((message) => <ChatBubble key={message.id} message={message} />)
          )}
        </div>

        <form className="composer" onSubmit={submitMessage}>
          <label htmlFor="treasury-command">Treasury command</label>
          <div className="composer-row">
            <textarea
              id="treasury-command"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Check HBAR price, send 1 HBAR to 0.0.xxxxx, issue receipt token, and audit it."
              rows={3}
              disabled={loading}
            />
            <div className="composer-actions">
              <button className="secondary-button" type="button" onClick={useDemoPrompt} disabled={loading}>
                Use demo
              </button>
              <button className="primary-button" type="submit" disabled={loading || !input.trim()}>
                {loading ? "Running" : "Run"}
              </button>
            </div>
          </div>
        </form>
      </section>
    </main>
  );
}

function summarizeStep(result: unknown): string {
  if (typeof result === "string") {
    return result.length > 180 ? `${result.slice(0, 180)}...` : result;
  }

  const serialized = JSON.stringify(result);
  return serialized.length > 180 ? `${serialized.slice(0, 180)}...` : serialized;
}

function StatusCard({
  icon,
  label,
  value
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <article className="status-card">
      <span className="status-icon" aria-hidden="true">
        {icon}
      </span>
      <div>
        <p>{label}</p>
        <strong>{value}</strong>
      </div>
    </article>
  );
}

function SetupState({ setup, error }: { setup: SetupResponse | null; error: string }) {
  if (error) {
    return (
      <div className="setup-line danger">
        <CircleAlert size={16} aria-hidden="true" />
        {error}
      </div>
    );
  }

  if (!setup) {
    return (
      <div className="setup-skeleton" aria-label="Loading setup">
        <span />
        <span />
        <span />
      </div>
    );
  }

  if (!setup.ready) {
    return (
      <div className="setup-list">
        {setup.missing.map((item) => (
          <div className="setup-line danger" key={item}>
            <CircleAlert size={16} aria-hidden="true" />
            Missing {item}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="setup-list">
      <div className="setup-line">
        <BadgeCheck size={16} aria-hidden="true" />
        Hedera credentials loaded
      </div>
      <div className={setup.chatReady ? "setup-line" : "setup-line danger"}>
        {setup.chatReady ? <BadgeCheck size={16} aria-hidden="true" /> : <CircleAlert size={16} aria-hidden="true" />}
        {setup.chatReady ? "Chat agent ready" : `Chat missing ${setup.chatMissing.join(", ")}`}
      </div>
      <div className="setup-line">
        <Coins size={16} aria-hidden="true" />
        {setup.writeTools.length} write tools available
      </div>
      <div className="setup-line">
        <FileText size={16} aria-hidden="true" />
        {setup.auditTopicId ? `Audit topic ${setup.auditTopicId}` : "Audit hook not configured"}
      </div>
    </div>
  );
}

function ChatBubble({ message }: { message: Message }) {
  return (
    <article className={`message ${message.role} ${message.state || ""}`}>
      <div className="message-meta">{message.role === "user" ? "Operator" : "HederaOps"}</div>
      <p>{message.text}</p>
      {message.tools?.length ? <ToolTrace tools={message.tools} /> : null}
    </article>
  );
}

function ToolTrace({ tools }: { tools: ToolEvent[] }) {
  return (
    <ol className="tool-trace" aria-label="Tool trace">
      {tools.map((tool, index) => (
        <li key={`${tool.name}-${tool.status}-${index}`}>
          <span data-status={tool.status} />
          <div>
            <strong>{tool.label}</strong>
            {tool.output ? <small>{tool.output}</small> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
