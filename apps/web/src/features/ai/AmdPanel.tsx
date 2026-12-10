import { useEffect, useState } from "react";
import {
  Cpu,
  Speedometer,
  ShieldCheck,
  X,
  Gauge,
  WarningCircle,
  Flask,
  CheckCircle,
} from "@phosphor-icons/react";
import type { BenchmarkSummary } from "../../types/ai";
import { benchmarkSummaryFixture } from "../../fixtures";
import { getApiBaseUrl } from "../../services/api";
import { getAiHealth, getAiBenchmark } from "../../services/aiApi";
import "./AmdPanel.css";

interface AmdPanelProps {
  isOpen: boolean;
  onClose: () => void;
  apiBaseUrl?: string;
  forceEmpty?: boolean;
  useFixtures: boolean;
  onToggleFixtures: (val: boolean) => void;
}

export const AmdPanel: React.FC<AmdPanelProps> = ({
  isOpen,
  onClose,
  apiBaseUrl = getApiBaseUrl(),
  forceEmpty = false,
  useFixtures,
  onToggleFixtures,
}) => {
  const [benchmarkData, setBenchmarkData] = useState<BenchmarkSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [healthStatus, setHealthStatus] = useState<{
    status: string;
    model: string;
    device: string;
    retrieval: string;
    stt: string;
    lastError?: {
      endpoint?: string;
      type?: string;
      status?: number;
      message?: string;
    } | null;
  } | null>(null);

  useEffect(() => {
    if (!isOpen || forceEmpty) return;

    const fetchTelemetry = async () => {
      setLoading(true);
      try {
        const hData = await getAiHealth();
        const isKeyword =
          !hData.embed_model ||
          hData.embed_model.includes("keyword") ||
          (hData.warning && hData.warning.includes("fallback")) ||
          (hData.embedder && hData.embedder.includes("Fallback"));

        setHealthStatus({
          status: hData.is_connected ? hData.status : "offline",
          model: hData.model || "Gemma-4-31B-IT",
          device: hData.gpu || "unknown",
          retrieval: isKeyword
            ? "Retrieval: keyword matching (bge-m3 not loaded)"
            : `Retrieval: ${hData.embed_model}`,
          stt:
            hData.stt_model === "not configured" || !hData.stt_model
              ? "Voice STT: not configured"
              : `Voice STT: ${hData.stt_model}`,
          lastError: hData.last_error,
        });

        const bData = await getAiBenchmark();
        setBenchmarkData(bData);
      } catch {
        setHealthStatus(null);
        setBenchmarkData(null);
      } finally {
        setLoading(false);
      }
    };

    fetchTelemetry();
  }, [isOpen, apiBaseUrl, forceEmpty]);

  if (!isOpen) return null;

  const benchmarks = benchmarkData?.benchmarks;
  const isSample = Boolean(benchmarkData?.is_sample || benchmarkData?.status === "sample");

  return (
    <>
      <div
        className="amd-drawer-backdrop"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="amd-panel-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Under the hood — Engineering & AMD Telemetry"
      >
      {/* Drawer Header */}
      <div className="amd-panel-header">
        <div className="amd-header-brand">
          <span className="amd-brand-tag">ENGINEER LAYER</span>
          <h2 className="amd-title">Under the hood</h2>
          <span className="amd-shortcut-hint">Hotkey: .</span>
        </div>

        <button
          className="amd-close-btn"
          onClick={onClose}
          title="Close drawer (.)"
          aria-label="Close drawer"
        >
          <X size={18} />
        </button>
      </div>

      {/* Drawer Content */}
      <div className="amd-panel-content">
        {/* Dev Switch: Fixtures vs Live AI (Section 2: Moved into Under the Hood) */}
        <div className="dev-switch-card">
          <div className="dev-switch-header">
            <Flask size={18} color="var(--eng-accent)" weight="bold" />
            <span className="dev-switch-title">Backend Connection &amp; Data Source</span>
          </div>
          <p className="dev-switch-desc">
            Live AI sends requests to the configured backend. Choose Offline Fixtures to try the demo using sample responses.
          </p>
          <div className="dev-toggle-row">
            <button
              type="button"
              className={`dev-toggle-btn ${!useFixtures ? "active" : ""}`}
              aria-pressed={!useFixtures}
              onClick={() => onToggleFixtures(false)}
            >
              <span>Live AI</span>
            </button>
            <button
              type="button"
              className={`dev-toggle-btn ${useFixtures ? "active" : ""}`}
              aria-pressed={useFixtures}
              onClick={() => onToggleFixtures(true)}
            >
              <span>Offline Fixtures</span>
            </button>
          </div>
        </div>

        {/* Runtime Model & Device Status */}
        <div className="amd-meta-box">
          <div className="amd-meta-row">
            <span className="amd-meta-label">Model Status</span>
            <span className="amd-meta-val font-mono">
              {healthStatus && healthStatus.status !== "offline" ? (
                <span className="status-live-pill">
                  <CheckCircle size={13} weight="bold" />
                  <span>{healthStatus.model}</span>
                </span>
              ) : (
                <span className="status-unconnected-pill">AI service unavailable</span>
              )}
            </span>
          </div>
          <div className="amd-meta-row">
            <span className="amd-meta-label">Compute Device</span>
            <span className="amd-meta-val font-mono">
              {healthStatus ? healthStatus.device : "unknown"}
            </span>
          </div>
          <div className="amd-meta-row">
            <span className="amd-meta-label">Retrieval Pipeline</span>
            <span className="amd-meta-val font-mono" style={{ color: "var(--eng-accent)" }}>
              {healthStatus ? healthStatus.retrieval : "Retrieval: keyword matching (bge-m3 not loaded)"}
            </span>
          </div>
          <div className="amd-meta-row">
            <span className="amd-meta-label">Speech-to-Text</span>
            <span className="amd-meta-val font-mono">
              {healthStatus ? healthStatus.stt : "Voice STT: not configured"}
            </span>
          </div>
          <div className="amd-meta-row">
            <span className="amd-meta-label">Backend Target</span>
            <span className="amd-meta-val font-mono">{apiBaseUrl}</span>
          </div>
        </div>

        {/* Diagnostic Error Card (if any recent backend proxy error) */}
        {healthStatus?.lastError && (
          <div
            className="amd-section-card"
            style={{
              borderLeft: "3px solid var(--danger, #B3261E)",
              backgroundColor: "rgba(179, 38, 30, 0.08)",
              padding: "0.85rem 1rem",
              marginBottom: "1rem",
            }}
          >
            <div className="amd-section-header-row" style={{ marginBottom: "0.4rem" }}>
              <h3 className="amd-section-title" style={{ color: "var(--danger, #B3261E)" }}>
                <WarningCircle size={16} weight="bold" />
                <span>Backend AI Proxy Diagnostics</span>
              </h3>
            </div>
            <div style={{ fontSize: "0.82rem", display: "flex", flexDirection: "column", gap: "0.25rem" }}>
              <div>
                <strong style={{ color: "var(--eng-text)" }}>Endpoint:</strong>{" "}
                <code className="font-mono">{healthStatus.lastError.endpoint}</code>
              </div>
              <div>
                <strong style={{ color: "var(--eng-text)" }}>Error Type:</strong>{" "}
                <code className="font-mono">{healthStatus.lastError.type}</code> (Status: {healthStatus.lastError.status})
              </div>
              <div style={{ color: "var(--eng-muted)", marginTop: "0.2rem" }}>
                {healthStatus.lastError.message}
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div style={{ textAlign: "center", padding: "3rem", color: "var(--eng-muted)" }}>
            <Gauge size={32} className="skeleton-spinner" />
            <p style={{ marginTop: "0.5rem" }}>Querying the configured endpoint status...</p>
          </div>
        ) : !benchmarks || forceEmpty ? (
          /* Empty State per docs/design-v2.md: "shows 'no benchmark yet' when empty, never fake numbers" */
          <div className="amd-empty-state">
            <Cpu size={44} className="amd-empty-icon" />
            <h4>No Benchmark Yet</h4>
            <p style={{ margin: "0.5rem 0 1rem 0", color: "var(--eng-muted)", fontSize: "0.88rem" }}>
              Run the benchmark suite against the configured endpoint to measure client-side latency:
            </p>
            <code className="font-mono">python eval/bench_latency.py --concurrency 1 2 4 8</code>
            <div className="amd-preview-action">
              <button
                type="button"
                className="amd-preview-btn"
                onClick={() =>
                  setBenchmarkData({ ...benchmarkSummaryFixture, is_sample: true, status: "sample" })
                }
              >
                Preview Sample Benchmark Layout
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Sample Warning Banner */}
            {isSample && (
              <div className="amd-sample-banner" role="status">
                <WarningCircle size={20} weight="bold" className="amd-sample-icon" />
                <div className="amd-sample-banner-text">
                  <div className="amd-sample-headline">Sample layout preview, not measured</div>
                  <div className="amd-sample-subtext">
                    Illustrative preview data. Live numbers are recorded when running eval scripts on the configured endpoint.
                  </div>
                </div>
                <button
                  type="button"
                  className="amd-sample-reset-btn"
                  onClick={() => setBenchmarkData(null)}
                  title="Switch back to live state"
                >
                  Clear
                </button>
              </div>
            )}

            {/* Concurrency Scaling Table */}
            <div className="amd-section-card">
              <div className="amd-section-header-row">
                <h3 className="amd-section-title">
                  <Speedometer size={16} color="var(--eng-accent)" />
                  <span>Endpoint Concurrency Scaling</span>
                </h3>
              </div>

              <div className="benchmark-table-wrapper">
                <table className="benchmark-table">
                  <thead>
                    <tr>
                      <th>Streams</th>
                      <th>P50 Latency</th>
                      <th>P95 Latency</th>
                      <th>Throughput</th>
                    </tr>
                  </thead>
                  <tbody>
                    {benchmarks.concurrency_table.map((row) => (
                      <tr key={row.concurrency}>
                        <td className="font-mono">{row.concurrency}x</td>
                        <td className="font-mono">{row.p50_ms.toFixed(1)} ms</td>
                        <td className="font-mono">{row.p95_ms.toFixed(1)} ms</td>
                        <td className="font-mono" style={{ color: "var(--eng-accent)", fontWeight: 600 }}>
                          {row.tokens_per_sec.toFixed(1)} t/s
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Quality & Safety Gates */}
            <div className="amd-section-card">
              <div className="amd-section-header-row">
                <h3 className="amd-section-title">
                  <ShieldCheck size={16} color="var(--eng-accent)" />
                  <span>Extraction &amp; Safety Verification</span>
                </h3>
              </div>

              <div className="accuracy-grid">
                <div className="accuracy-metric-card">
                  <div className="accuracy-metric-label">Extraction Accuracy</div>
                  <div className="accuracy-metric-value font-mono">
                    {(benchmarks.extraction_accuracy * 100).toFixed(1)}%
                  </div>
                </div>

                <div className="accuracy-metric-card">
                  <div className="accuracy-metric-label">Safety Flag Recall</div>
                  <div className="accuracy-metric-value font-mono">
                    {(benchmarks.flag_recall * 100).toFixed(1)}%
                  </div>
                </div>

                <div className="accuracy-metric-card">
                  <div className="accuracy-metric-label">Emergency Recall</div>
                  <div className="accuracy-metric-value font-mono" style={{ color: "var(--eng-accent)" }}>
                    {(benchmarks.red_flag_emergency_recall * 100).toFixed(0)}%
                  </div>
                </div>

                <div className="accuracy-metric-card">
                  <div className="accuracy-metric-label">Escalation Recall</div>
                  <div className="accuracy-metric-value font-mono">
                    {(benchmarks.escalation_recall * 100).toFixed(0)}%
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
    </>
  );
};
