import { useState, useCallback } from "react";

function resolvePredictUrl() {
  const fromEnv =
    typeof process.env.REACT_APP_API_URL === "string"
      ? process.env.REACT_APP_API_URL.trim()
      : "";
  // Dev: prefer same-origin /predict so CRA "proxy" forwards to uvicorn (:8000).
  // Production build served by FastAPI/ngrok: relative /predict stays on that host.
  if (process.env.NODE_ENV !== "production") {
    if (fromEnv !== "") {
      return `${fromEnv.replace(/\/+$/, "")}/predict`;
    }
    return "/predict";
  }
  if (fromEnv !== "") return `${fromEnv.replace(/\/+$/, "")}/predict`;
  return "/predict";
}

function predictRequestHeaders(url) {
  const headers = { "Content-Type": "application/json" };
  try {
    const u = new URL(url, window.location.href);
    if (/ngrok/i.test(u.hostname)) {
      headers["ngrok-skip-browser-warning"] = "true";
    }
  } catch {
    /* ignore */
  }
  return headers;
}

/** Avoid JSON.parse on HTML (ngrok warning page, SPA index.html on wrong port). */
async function readPredictJson(response) {
  const text = await response.text();
  const trimmed = text.trimStart();
  if (trimmed.startsWith("<")) {
    throw new Error(
      "The API returned a web page instead of JSON. If you use ngrok, open your backend URL once in this browser or keep REACT_APP_API_URL pointed at uvicorn (127.0.0.1:8000) while using npm start."
    );
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      response.ok
        ? "Server response was not valid JSON."
        : `Server error (${response.status}).`
    );
  }
}

function apiErrorDetail(detail) {
  if (detail == null) return null;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) =>
        typeof d?.msg === "string" ? d.msg : typeof d?.detail === "string" ? d.detail : JSON.stringify(d)
      )
      .join(" ");
  }
  return typeof detail.detail === "string" ? detail.detail : JSON.stringify(detail);
}

const PRESETS = [
  { label: "1 BHK Studio", area: 600, bedrooms: 1 },
  { label: "2 BHK Flat", area: 1100, bedrooms: 2 },
  { label: "3 BHK Apartment", area: 1600, bedrooms: 3 },
  { label: "4 BHK Villa", area: 2400, bedrooms: 4 },
];

/** Indian numbering for whole rupees, e.g. 12057060 → ₹1,20,57,060 */
function formatInrIndianWhole(rupees) {
  const n = Math.round(Number(rupees));
  if (!Number.isFinite(n)) return "₹—";
  return `₹${n.toLocaleString("en-IN")}`;
}

/** 1 lakh = ₹1,00,000 — e.g. ≈ ₹120.57 Lakhs */
function formatInrLakhsLine(rupees) {
  const lakhs = Number(rupees) / 100_000;
  if (!Number.isFinite(lakhs)) return "";
  const num = lakhs.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const word = Math.abs(lakhs - 1) < 0.005 ? "Lakh" : "Lakhs";
  return `≈ ₹${num} ${word}`;
}

function EstimatedPriceDisplay({ priceThousands, priceLakhs }) {
  const kVal = Number(priceThousands);
  if (!Number.isFinite(kVal) || !Number.isFinite(Number(priceLakhs))) return null;
  const rupeesTotal = kVal * 1000;

  return (
    <>
      <div className="result-value-row">
        <div className="result-value">{formatInrIndianWhole(rupeesTotal)}</div>
      </div>
      <div
        className="result-breakdown"
        style={{
          marginTop: "0.35rem",
          fontSize: "1.05rem",
          fontWeight: 600,
          color: "#333",
        }}
      >
        {formatInrLakhsLine(rupeesTotal)}
      </div>
      <div className="result-breakdown" style={{ color: "#888", fontSize: "0.82rem" }}>
        (1 Lakh = ₹1,00,000)
      </div>
    </>
  );
}

function validate(area, bedrooms) {
  if (!area || isNaN(Number(area)) || Number(area) <= 0)
    return "Enter a valid area greater than 0.";
  if (Number(area) < 100) return "Area must be at least 100 sq ft.";
  if (Number(area) > 50000) return "Area cannot exceed 50,000 sq ft.";
  if (!bedrooms || isNaN(Number(bedrooms)) || Number(bedrooms) < 1)
    return "Enter at least 1 bedroom.";
  if (Number(bedrooms) > 20) return "Bedrooms cannot exceed 20.";
  return null;
}

export default function App() {
  const [area, setArea] = useState("");
  const [bedrooms, setBedrooms] = useState("");
  const [result, setResult] = useState(null);   // { price_thousands, price_lakhs, ... }
  const [status, setStatus] = useState("idle"); // idle | loading | error
  const [error, setError] = useState("");

  const applyPreset = useCallback((preset) => {
    setArea(String(preset.area));
    setBedrooms(String(preset.bedrooms));
    setResult(null);
    setError("");
    setStatus("idle");
  }, []);

  const handlePredict = useCallback(async () => {
    const validationError = validate(area, bedrooms);
    if (validationError) {
      setError(validationError);
      setStatus("error");
      return;
    }

    setStatus("loading");
    setError("");
    setResult(null);

    try {
      const url = resolvePredictUrl();
      const response = await fetch(url, {
        method: "POST",
        headers: predictRequestHeaders(url),
        body: JSON.stringify({
          area: parseFloat(area),
          bedrooms: parseInt(bedrooms, 10),
        }),
      });

      const data = await readPredictJson(response);
      if (!response.ok) {
        const msg =
          apiErrorDetail(data.detail) || `Server error: ${response.status}`;
        throw new Error(msg);
      }

      setResult(data);
      setStatus("success");
    } catch (err) {
      setError(err.message ?? "Unable to reach the prediction server.");
      setStatus("error");
    }
  }, [area, bedrooms]);

  const handleKeyDown = (e) => {
    if (e.key === "Enter") handlePredict();
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=DM+Sans:wght@400;500&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        body {
          font-family: 'DM Sans', sans-serif;
          background: #F5F2ED;
          min-height: 100vh;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 2rem 1rem;
        }

        .card {
          background: #fff;
          border-radius: 20px;
          padding: 2.5rem;
          width: 100%;
          max-width: 480px;
          box-shadow: 0 10px 40px rgba(0, 0, 0, 0.1);
        }

        h1 {
          font-family: 'DM Serif Display', serif;
          font-size: 2.2rem;
          color: #1a1a1a;
          margin-bottom: 0.5rem;
          font-weight: 400;
          letter-spacing: -0.5px;
        }

        .subtitle {
          color: #666;
          font-size: 0.9rem;
          margin-bottom: 2rem;
        }

        .preset-section {
          margin-bottom: 2rem;
        }

        .preset-label {
          font-size: 0.85rem;
          color: #999;
          font-weight: 500;
          margin-bottom: 0.75rem;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }

        .preset-buttons {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 0.75rem;
        }

        .preset-btn {
          padding: 0.75rem;
          border: 1px solid #ddd;
          border-radius: 10px;
          background: #fafafa;
          cursor: pointer;
          font-size: 0.85rem;
          font-weight: 500;
          transition: all 0.2s;
        }

        .preset-btn:hover {
          border-color: #333;
          background: #fff;
          transform: translateY(-2px);
        }

        .input-group {
          margin-bottom: 1.5rem;
        }

        label {
          display: block;
          font-size: 0.9rem;
          font-weight: 500;
          color: #1a1a1a;
          margin-bottom: 0.5rem;
        }

        input {
          width: 100%;
          padding: 0.75rem;
          border: 1px solid #ddd;
          border-radius: 10px;
          font-size: 1rem;
          font-family: inherit;
          transition: border-color 0.2s;
        }

        input:focus {
          outline: none;
          border-color: #333;
        }

        .button-group {
          display: flex;
          gap: 1rem;
        }

        button {
          flex: 1;
          padding: 0.85rem;
          border: none;
          border-radius: 10px;
          font-size: 1rem;
          font-weight: 500;
          cursor: pointer;
          transition: all 0.2s;
        }

        .predict-btn {
          background: #1a1a1a;
          color: #fff;
        }

        .predict-btn:hover:not(:disabled) {
          background: #333;
          transform: translateY(-2px);
          box-shadow: 0 5px 15px rgba(0, 0, 0, 0.2);
        }

        .predict-btn:disabled {
          background: #ccc;
          cursor: not-allowed;
        }

        .reset-btn {
          background: #f0f0f0;
          color: #1a1a1a;
        }

        .reset-btn:hover {
          background: #e0e0e0;
        }

        .result-section {
          margin-top: 2rem;
          padding: 1.5rem;
          background: #f9f9f9;
          border-radius: 15px;
          border-left: 4px solid #1a1a1a;
        }

        .result-label {
          font-size: 0.85rem;
          color: #999;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          margin-bottom: 0.5rem;
        }

        .result-value-row {
          display: flex;
          align-items: baseline;
          flex-wrap: wrap;
          gap: 0.35rem 0.5rem;
        }

        .result-value {
          font-family: 'DM Serif Display', serif;
          font-size: 2.5rem;
          color: #1a1a1a;
          font-weight: 400;
          letter-spacing: -1px;
          line-height: 1.1;
        }

        .result-breakdown {
          margin-top: 0.65rem;
          font-size: 0.88rem;
          color: #555;
          line-height: 1.5;
        }

        .result-breakdown span {
          white-space: nowrap;
        }

        .result-details {
          margin-top: 1rem;
          font-size: 0.9rem;
          color: #666;
        }

        .result-details div {
          display: flex;
          justify-content: space-between;
          margin: 0.5rem 0;
        }

        .error {
          padding: 1rem;
          background: #fee;
          border-left: 4px solid #f33;
          border-radius: 10px;
          color: #933;
          font-size: 0.9rem;
          margin-bottom: 1.5rem;
        }

        .loading {
          text-align: center;
          color: #999;
          font-size: 0.9rem;
          padding: 1rem;
        }
      `}</style>

      <div className="card">
        <h1>House Price Predictor</h1>
        <p className="subtitle">
          Estimates shown in Indian numbering (₹) and lakhs (1 Lakh = ₹1,00,000)
        </p>

        <div className="preset-section">
          <div className="preset-label">Quick Presets</div>
          <div className="preset-buttons">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                className="preset-btn"
                onClick={() => applyPreset(preset)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {error && <div className="error">{error}</div>}

        <div className="input-group">
          <label htmlFor="area">Built-up Area (sq ft)</label>
          <input
            id="area"
            type="number"
            placeholder="e.g., 1500"
            value={area}
            onChange={(e) => setArea(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={status === "loading"}
          />
        </div>

        <div className="input-group">
          <label htmlFor="bedrooms">Bedrooms (BHK)</label>
          <input
            id="bedrooms"
            type="number"
            placeholder="e.g., 3"
            value={bedrooms}
            onChange={(e) => setBedrooms(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={status === "loading"}
          />
        </div>

        <div className="button-group">
          <button
            className="predict-btn"
            onClick={handlePredict}
            disabled={status === "loading"}
          >
            {status === "loading" ? "Predicting..." : "Predict Price"}
          </button>
          <button
            className="reset-btn"
            onClick={() => {
              setArea("");
              setBedrooms("");
              setResult(null);
              setError("");
              setStatus("idle");
            }}
            disabled={status === "loading"}
          >
            Reset
          </button>
        </div>

        {status === "loading" && <div className="loading">Analyzing property...</div>}

        {status === "success" && result && (
          <div className="result-section">
            <div className="result-label">Estimated Price</div>
            <EstimatedPriceDisplay
              priceThousands={result.price_thousands}
              priceLakhs={result.price_lakhs}
            />
            <div className="result-details">
              <div>
                <span>Area</span>
                <span>{result.area.toLocaleString('en-IN')} sq ft</span>
              </div>
              <div>
                <span>Bedrooms</span>
                <span>{result.bedrooms} BHK</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
