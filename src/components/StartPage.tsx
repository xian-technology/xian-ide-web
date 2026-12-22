import { useState } from "react";
import { ArrowUpRight } from "lucide-react";

import type { IDE } from "../hooks/useIDE";
import { TEMPLATES } from "../lib/contract-templates";
import { OpenContractForm } from "./OpenContractForm";

const GUIDE_URL = "https://docs.xian.technology/smart-contracts/";

function lineTone(line: string): string {
  if (line.startsWith("@")) return "decorator";
  return line.trimStart().startsWith("#") ? "comment" : "";
}

/** Where every task starts: write a contract, or open one that is already deployed. */
export function StartPage({ ide, onOpened }: { ide: IDE; onOpened: () => void }) {
  const [previewId, setPreviewId] = useState<string>("token");
  const preview = TEMPLATES.find(({ id }) => id === previewId) ?? TEMPLATES[0];
  return (
    <div className="start">
      <div className="start-content">
        <div className="start-tasks">
          <h1>Write a contract.<br />Put it on-chain.</h1>
          <section>
            <h2>Start a draft</h2>
            <ul className="templates">
              {TEMPLATES.map((template) => (
                <li key={template.id}>
                  <button
                    type="button"
                    data-previewed={template.id === preview.id}
                    onMouseEnter={() => setPreviewId(template.id)}
                    onFocus={() => setPreviewId(template.id)}
                    onClick={() => { ide.createDraft(`${template.id}.py`, template.code); onOpened(); }}
                  >
                    <strong>{template.name}</strong>
                    <span>{template.summary}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h2>Open a deployed contract</h2>
            <p>Read its source, look up its state and call its functions.</p>
            <OpenContractForm ide={ide} id="start-open" onOpened={onOpened} />
          </section>
          <a className="guide-link" href={GUIDE_URL} target="_blank" rel="noreferrer">
            Contract language guide <ArrowUpRight size={14} aria-hidden="true" />
          </a>
        </div>
        <pre className="start-preview" key={preview.id} aria-hidden="true">
          {preview.code.split("\n").slice(0, 34).map((line, index) => (
            <code key={index} className={lineTone(line)}>{line || " "}</code>
          ))}
        </pre>
      </div>
    </div>
  );
}
