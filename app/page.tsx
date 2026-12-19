
"use client";

import { useEffect, useRef, useState } from "react";

type Factors = {
  faceVisibility: number;
  lighting: number;
  framing: number;
  expression: number;
  background: number;
  authenticity: number;
  sharpness: number;
};

type AnalysisResult = {
  success: boolean;
  assessable: boolean;
  suitable: boolean;
  verdict: string;
  recommendation: string;
  score: number | null;
  factors: Factors | null;
  weights?: Record<string, number>;
  strengths: string[];
  weaknesses: string[];
  improvements: string[];
  safetyFlags: string[];
  observations?: {
    groupPhoto: boolean;
    faceObstructed: boolean;
  };
  message?: string;
  error?: string;
};

const factorLabels: Record<keyof Factors, string> = {
  faceVisibility: "Face visibility",
  lighting: "Lighting",
  framing: "Framing",
  expression: "Expression",
  background: "Background",
  authenticity: "Authenticity",
  sharpness: "Sharpness",
};

export default function Home() {
  const inputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }

    const url = URL.createObjectURL(file);
    setPreview(url);

    return () => URL.revokeObjectURL(url);
  }, [file]);

  function selectFile(selectedFile?: File) {
    if (!selectedFile) return;

    setError("");
    setResult(null);

    const allowedTypes = ["image/jpeg", "image/png"];

    if (!allowedTypes.includes(selectedFile.type)) {
      setFile(null);
      setError("Please upload a JPG or PNG image.");
      return;
    }

    if (selectedFile.size > 5 * 1024 * 1024) {
      setFile(null);
      setError("Image size must be 5 MB or less.");
      return;
    }

    setFile(selectedFile);
  }

  function resetAnalysis() {
    setFile(null);
    setResult(null);
    setError("");

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  async function analyzePhoto() {
    if (!file) {
      setError("Please upload a photo first.");
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const formData = new FormData();
      formData.append("image", file);

      const response = await fetch("/api/analyze", {
        method: "POST",
        body: formData,
      });

      const data: AnalysisResult = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || data.message || "Photo analysis failed."
        );
      }

      if (!data.assessable) {
        setResult(data);
        return;
      }

      setResult(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  function scoreColor(score: number) {
    if (score >= 8) return "#16a34a";
    if (score >= 6) return "#ca8a04";
    return "#dc2626";
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a href="/" className="brand">
          <span className="brand-icon">D</span>
          <span>DatePe</span>
        </a>

        <span className="topbar-label">AI Profile Photo Analyzer</span>
      </header>

      <section className="hero">
        <div className="eyebrow">SMART PHOTO ANALYSIS</div>

        <h1>
          Make your first
          <br />
          impression <span>count.</span>
        </h1>

        <p>
          Upload your profile photo and get AI-powered feedback
          on its clarity, lighting, framing and overall quality.
        </p>
      </section>

      <section className="analyzer-card">
        <div className="section-heading">
          <div>
            <h2>Analyze your profile photo</h2>
            <p>Choose one clear photo of yourself.</p>
          </div>
          <span className="step-label">STEP 01</span>
        </div>

        {!preview ? (
          <div
            className={`upload-area ${dragging ? "dragging" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              selectFile(e.dataTransfer.files[0]);
            }}
          >
            <div className="upload-icon">↑</div>

            <h3>Upload your photo</h3>
            <p>Drag and drop your image here or browse files</p>

            <button
              className="primary-button"
              onClick={() => inputRef.current?.click()}
              type="button"
            >
              Choose photo
            </button>

            <span className="file-info">
              JPG or PNG · Maximum file size 5 MB
            </span>

            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png"
              hidden
              onChange={(e) => selectFile(e.target.files?.[0])}
            />
          </div>
        ) : (
          <div className="preview-area">
            <div className="preview-image-wrap">
              <img src={preview} alt="Selected profile photo" />
            </div>

            <div className="preview-details">
              <strong>{file?.name}</strong>
              <span>
                {file ? (file.size / (1024 * 1024)).toFixed(2) : "0"} MB
              </span>

              <button
                className="text-button"
                type="button"
                onClick={() => inputRef.current?.click()}
              >
                Change photo
              </button>

              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png"
                hidden
                onChange={(e) => selectFile(e.target.files?.[0])}
              />
            </div>
          </div>
        )}

        {error && <div className="error-message">{error}</div>}

        {file && (
          <div className="analyze-actions">
            <button
              className="primary-button analyze-button"
              onClick={analyzePhoto}
              disabled={loading}
              type="button"
            >
              {loading ? "Analyzing photo..." : "Analyze my photo"}
            </button>

            <button
              className="text-button"
              onClick={resetAnalysis}
              disabled={loading}
              type="button"
            >
              Remove photo
            </button>
          </div>
        )}

        {loading && (
          <div className="loading-message">
            <div className="spinner" />
            <p>Our AI is analyzing your photo. Please wait...</p>
          </div>
        )}
      </section>

      {result && (
        <section className="results-section">
          {!result.assessable ? (
            <div className="result-card">
              <h2>Photo could not be assessed</h2>
              <p>
                {result.message ||
                  "Please upload a clearer individual profile photo."}
              </p>
              <button className="primary-button" onClick={resetAnalysis}>
                Try another photo
              </button>
            </div>
          ) : (
            <>
              <div className="results-heading">
                <div>
                  <span className="step-label">STEP 02</span>
                  <h2>Your photo analysis</h2>
                  <p>Here is your photo quality report.</p>
                </div>
              </div>

              <div className="result-card score-card">
                <div className="score-details">
                  <span className="result-label">OVERALL PHOTO SCORE</span>
                  <div
                    className="score-number"
                    style={{ color: scoreColor(result.score ?? 0) }}
                  >
                    {result.score?.toFixed(1)}
                    <small>/10</small>
                  </div>
                  <h3>{result.verdict}</h3>
                  <p>{result.recommendation}</p>
                </div>

                <div className="score-circle">
                  <svg viewBox="0 0 120 120">
                    <circle
                      cx="60"
                      cy="60"
                      r="49"
                      className="circle-bg"
                    />
                    <circle
                      cx="60"
                      cy="60"
                      r="49"
                      className="circle-progress"
                      stroke={scoreColor(result.score ?? 0)}
                      strokeDasharray={`${
                        ((result.score ?? 0) / 10) * 307.9
                      } 307.9`}
                    />
                  </svg>
                  <span>{result.score?.toFixed(1)}</span>
                </div>
              </div>

              <div className="result-card">
                <h3>Photo quality breakdown</h3>
                <p className="card-description">
                  Individual scores across seven quality factors.
                </p>

                <div className="factor-list">
                  {result.factors &&
                    (Object.keys(factorLabels) as (keyof Factors)[]).map(
                      (key) => {
                        const value = result.factors![key];

                        return (
                          <div className="factor-item" key={key}>
                            <div className="factor-top">
                              <span>{factorLabels[key]}</span>
                              <strong>{value}/10</strong>
                            </div>

                            <div className="factor-track">
                              <div
                                className="factor-fill"
                                style={{
                                  width: `${value * 10}%`,
                                  background: scoreColor(value),
                                }}
                              />
                            </div>
                          </div>
                        );
                      }
                    )}
                </div>
              </div>

              <div className="feedback-grid">
                <div className="result-card feedback-card">
                  <h3>✓ Strengths</h3>
                  {result.strengths?.length ? (
                    <ul>
                      {result.strengths.map((item, index) => (
                        <li key={index}>{item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>No specific strengths identified.</p>
                  )}
                </div>

                <div className="result-card feedback-card">
                  <h3>! Areas to improve</h3>
                  {result.weaknesses?.length ? (
                    <ul>
                      {result.weaknesses.map((item, index) => (
                        <li key={index}>{item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>No major weaknesses identified.</p>
                  )}
                </div>
              </div>

              <div className="result-card">
                <h3>Recommendations</h3>
                <ul className="improvement-list">
                  {result.improvements?.length ? (
                    result.improvements.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))
                  ) : (
                    <li>No additional recommendations.</li>
                  )}
                </ul>
              </div>

              {result.safetyFlags?.length > 0 && (
                <div className="result-card">
                  <h3>Safety observations</h3>
                  <ul>
                    {result.safetyFlags.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              <button
                className="primary-button new-analysis-button"
                onClick={resetAnalysis}
              >
                Analyze another photo
              </button>
            </>
          )}
        </section>
      )}

      <footer className="footer">
        <p>
          DatePe Photo Analyzer · AI-powered photo quality feedback
        </p>
        <span>
          This tool evaluates photo presentation quality, not a person's
          attractiveness or identity.
        </span>
      </footer>
    </main>
  );
}
