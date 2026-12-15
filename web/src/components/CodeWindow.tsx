// An editor-style code panel: file tabs, line numbers, light syntax colouring, copy and (optionally) download.
// The colouring is a small tokenizer (comments, strings, numbers, keywords); it never changes the text that is copied.
import { useId, useRef, useState, type ReactNode } from "react";

export type CodeFile = { name: string; lang: "bash" | "ts" | "rust" | "text" | "md" | "json"; code: string; download?: boolean; note?: ReactNode };

const KEYWORDS: Record<string, string[]> = {
  ts: ["import", "from", "const", "let", "await", "async", "new", "return", "export", "function", "type", "if", "else"],
  rust: ["use", "pub", "fn", "let", "struct", "enum", "trait", "impl", "match", "Some", "None", "mut", "self", "Self", "Env", "Option"],
  bash: ["stellar", "cd", "npm", "node", "cargo", "git", "npx"],
  json: [], text: [], md: [],
};

type Tok = { t: string; c?: "com" | "str" | "num" | "kw" | "head" };

function tokenize(line: string, lang: CodeFile["lang"]): Tok[] {
  if (lang === "text") return [{ t: line }];
  if (lang === "md") {
    if (/^#{1,6} /.test(line)) return [{ t: line, c: "head" }];
    if (/^\s*>/.test(line)) return [{ t: line, c: "com" }];
    return [{ t: line }];
  }
  const out: Tok[] = [];
  const com = lang === "bash" ? /^#/ : /^\/\//;
  const kws = new Set(KEYWORDS[lang]);
  let i = 0;
  while (i < line.length) {
    const rest = line.slice(i);
    if (com.test(rest) && (lang !== "bash" || i === 0 || /\s/.test(line[i - 1]))) { out.push({ t: rest, c: "com" }); break; }
    const str = rest.match(/^("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?)/);
    if (str) { out.push({ t: str[0], c: "str" }); i += str[0].length; continue; }
    const word = rest.match(/^[A-Za-z_][A-Za-z0-9_]*/);
    if (word) { out.push({ t: word[0], c: kws.has(word[0]) ? "kw" : undefined }); i += word[0].length; continue; }
    const num = rest.match(/^\d[\d_]*/);
    if (num) { out.push({ t: num[0], c: "num" }); i += num[0].length; continue; }
    out.push({ t: line[i] }); i++;
  }
  return out;
}

export default function CodeWindow({ files, label, maxHeight }: { files: CodeFile[]; label: string; maxHeight?: number }) {
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);
  const id = useId();
  const tabsRef = useRef<HTMLDivElement>(null);
  const raw = files[active];
  const f = { ...raw, code: raw.code.replace(/\r\n?/g, "\n") }; // same text on every OS, also when copied or downloaded
  const lines = f.code.replace(/\n$/, "").split("\n");

  const copy = async () => {
    try { await navigator.clipboard.writeText(f.code); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { setCopied(false); }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([f.code], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = f.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  // Arrow keys move between tabs (the WAI-ARIA tabs pattern).
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const n = (active + (e.key === "ArrowRight" ? 1 : files.length - 1)) % files.length;
    setActive(n);
    (tabsRef.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[n])?.focus();
  };

  return (
    <div className="cw" aria-label={label} role="group">
      <div className="cw-bar">
        <div className="cw-tabs" role="tablist" aria-label={`${label}: files`} ref={tabsRef} onKeyDown={onKey}>
          {files.map((x, i) => (
            <button key={x.name} role="tab" id={`${id}-t${i}`} aria-selected={i === active} aria-controls={`${id}-p`} tabIndex={i === active ? 0 : -1}
              className={`cw-tab ${i === active ? "on" : ""}`} onClick={() => setActive(i)}>
              {x.name}
            </button>
          ))}
        </div>
        <div className="cw-actions">
          <span className="cw-lang">{f.lang === "ts" ? "TypeScript" : f.lang === "rust" ? "Rust" : f.lang === "bash" ? "Shell" : f.lang === "md" ? "Markdown" : f.lang === "json" ? "JSON" : "Text"}</span>
          {f.download && <button className="cw-btn" onClick={download} aria-label={`Download ${f.name}`}>Download</button>}
          <button className="cw-btn" onClick={copy} aria-label={`Copy ${f.name}`}>{copied ? "Copied ✓" : "Copy"}</button>
          <span className="sr-only" aria-live="polite">{copied ? `${f.name} copied` : ""}</span>
        </div>
      </div>
      <div className="cw-body" role="tabpanel" id={`${id}-p`} aria-labelledby={`${id}-t${active}`} tabIndex={0} style={maxHeight ? { maxHeight } : undefined}>
        <pre className={`cw-pre ${f.lang === "md" || f.lang === "text" ? "wrap" : ""}`}>
          {lines.map((l, i) => (
            <div key={i} className="cw-line">
              <span className="cw-ln" aria-hidden="true">{i + 1}</span>
              <code>{tokenize(l, f.lang).map((t, j) => (t.c ? <span key={j} className={`tk-${t.c}`}>{t.t}</span> : t.t))}{l === "" ? "​" : ""}</code>
            </div>
          ))}
        </pre>
      </div>
      {f.note && <div className="cw-note">{f.note}</div>}
    </div>
  );
}
