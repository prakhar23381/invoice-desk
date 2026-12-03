"use client";
/** Small explainer of the nine stages: AI reads, code decides, people review (PLAN §8.5). */
import { Accordion, AccordionItem } from "@carbon/react";
import { MachineLearningModel, Rule, UserMultiple } from "@carbon/icons-react";
import styles from "./NewRun.module.scss";
import { InfoTip } from "@/ui/InfoTip";

const GROUPS = [
  {
    icon: MachineLearningModel,
    title: "AI reads",
    body: "The model transcribes the invoice into fixed fields with a confidence for each, and is told never to correct numbers. A second AI step writes the summary and the vendor email.",
    stages: ["Intake", "Read the PDF", "Extract fields (AI)"],
  },
  {
    icon: Rule,
    title: "Code decides",
    body: "Fixed rules check the arithmetic, the vendor master, the purchase order, goods received, amounts already billed and duplicates. Any reject rule rejects; any hold rule holds.",
    stages: ["Self-check", "Vendor match", "PO match + validate", "Decide"],
  },
  {
    icon: UserMultiple,
    title: "People review",
    body: "Held invoices go to the review queue with the one question to answer. A reviewer approves, rejects or links a different PO, with a note. The automatic decision stays on record.",
    stages: ["Explain (AI)", "Output & route", "Review queue"],
  },
];

export function HowItWorks() {
  return (
    <Accordion className={styles.how} size="lg">
      <AccordionItem title="How a decision is made" open>
        <div className={styles.howGrid}>
          {GROUPS.map((g, i) => (
            <div key={g.title} className={styles.howCol}>
              <div className={styles.howHead}>
                <g.icon size={20} />
                <span>
                  {i + 1}. {g.title}
                </span>
                <InfoTip label={`About ${g.title}`}>{g.body}</InfoTip>
              </div>
              <ol className={styles.howStages}>
                {g.stages.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </AccordionItem>
    </Accordion>
  );
}
