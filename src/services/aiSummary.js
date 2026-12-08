async function generateInspectionSummary(inspection) {
  if (!process.env.OPENROUTER_API_KEY || !process.env.OPENROUTER_MODEL) {
  throw new Error("OpenRouter is not configured");
}

const findings = inspection.answers.map((answer) => ({
  section: answer.section,
  question: answer.questionText,
  answer: answer.response,
  remark: answer.remark
}));
const response = await fetch(
  "https://openrouter.ai/api/v1/chat/completions",
  {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: process.env.OPENROUTER_MODEL,
      messages: [
        {
          role: "system",
          content: `
You are drafting a college inspection report for an inspector to review.

Write 180–250 words in plain text with these headings:
Overall assessment
Key findings
Recommended follow-up

Use the supplied checklist answers, score, and remarks only.
Explain the main areas that need attention and why they matter in practical terms.
Give specific, reasonable follow-up actions for "No" answers.
Mention strengths briefly rather than listing every "Yes" answer.
Group related findings to avoid repetition.

Do not invent causes, locations, evidence, deadlines, legal violations,
or completed corrective actions. If no remark explains a finding, say that
the inspector should add details rather than guessing.
Do not change or recalculate the supplied score.
Do not claim the institution has passed, failed, or received accreditation.
Do not use Markdown symbols such as ** or #.
`
        },
        {
  role: "user",
  content: JSON.stringify({
    score: inspection.score,
    findings
  })
}
      ],
      stream: false
    }),
    signal: AbortSignal.timeout(100000)
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || `OpenRouter returned HTTP ${response.status}`);
  }

  const draft = data.choices?.[0]?.message?.content?.trim();

  if (!draft) {
    throw new Error("OpenRouter returned an empty summary");
  }

  return draft;
}

module.exports = generateInspectionSummary;