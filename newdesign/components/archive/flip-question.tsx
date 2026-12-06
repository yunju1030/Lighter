"use client";

import { Fragment, useEffect, useState, type CSSProperties } from "react";
import styles from "./flip-question.module.css";

type Lines = readonly [string, string];
type Turn = { current: Lines; previous: Lines | null };

function QuestionLines({ lines, face }: { lines: Lines; face?: "outgoing" | "incoming" }) {
  return (
    <span className={face ? styles[face] : styles.resting}>
      {lines.map((line, row) => (
        <span className={styles.line} key={row}>
          {line.split(" ").map((word, index) => (
            <Fragment key={index}>
              {index > 0 && " "}
              <span
                className={styles.word}
                style={face ? { "--flap-delay": `${row * 60 + Math.min(index, 5) * 26}ms` } as CSSProperties : undefined}
              >
                <span className={styles.measure}>{word}</span>
                {face && <>
                  <span className={styles.top} data-word={word} />
                  <span className={styles.bottom} data-word={word} />
                </>}
              </span>
            </Fragment>
          ))}
        </span>
      ))}
    </span>
  );
}

export function FlipQuestion({ lines }: { lines: Lines }) {
  const [turn, setTurn] = useState<Turn>(() => ({ current: lines, previous: null }));

  if (lines[0] !== turn.current[0] || lines[1] !== turn.current[1]) {
    setTurn({ current: lines, previous: turn.current });
  }

  useEffect(() => {
    if (!turn.previous) return;
    const timer = window.setTimeout(() => {
      setTurn(active => active === turn ? { current: active.current, previous: null } : active);
    }, 760);
    return () => window.clearTimeout(timer);
  }, [turn]);

  return (
    <h1 id="about-title" aria-label={lines.join(" ")}>
      <span className={styles.board} key={turn.current.join("\n")} aria-hidden="true">
        {turn.previous && <QuestionLines lines={turn.previous} face="outgoing" />}
        <QuestionLines lines={turn.current} face={turn.previous ? "incoming" : undefined} />
      </span>
    </h1>
  );
}
