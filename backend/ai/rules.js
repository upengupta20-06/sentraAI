// Rules-based triage. It runs on every complaint so intake never waits for, or
// depends on, an outside AI service. When an OpenAI key is set, its result
// replaces this one a few seconds later (see ai/analyze.js).

const CATEGORY_RULES = {
  "Payment Issue": [
    [/\b(refund|charged?|deducted|payment|billing|invoice|overcharg\w*|double charge\w*)\b/g, 2],
    [/\b(card|bank|money|transaction|subscription|upi|paid|debit\w*|credit\w*)\b/g, 1],
  ],
  "Delivery Issue": [
    [/\b(deliver\w*|courier|shipping|shipment|shipped|parcel|package|tracking)\b/g, 2],
    [/\b(late|delay\w*|arriv\w*|lost|address|dispatch\w*|driver)\b/g, 1],
  ],
  "Account Access": [
    [/\b(log ?in|sign ?in|password|locked out|otp|two.factor|2fa|verification code|authenticat\w*)\b/g, 2],
    [/\b(account|username|access|reset|locked)\b/g, 1],
  ],
  Technical: [
    [/\b(crash\w*|bug|error|glitch\w*|freez\w*|frozen|not loading|won'?t load|outage|server)\b/g, 2],
    [/\b(app|website|page|screen|update|slow|loading)\b/g, 1],
  ],
  "Product Quality": [
    [/\b(defective|damaged|faulty|broken|torn|scratched|stopped working|poor quality|wrong (item|size|colou?r|product))\b/g, 2],
    [/\b(quality|warranty|replacement|material|expired|missing parts?)\b/g, 1],
  ],
};

const NEGATIVE =
  /\b(worst|terrible|awful|horrible|unacceptable|angry|furious|frustrat\w*|disappoint\w*|useless|pathetic|fraud\w*|stolen|hacked|unauthori[sz]ed|overcharg\w*|nobody|no one|hate|bad|poor|rude|ignored|broken|failed|fails|never|scam|cheat\w*|ridiculous|disgust\w*|unhelpful|damaged|defective|wrong|late|delay\w*|lost|crash\w*|problem|issue|complain\w*|unable|cannot|can'?t|won'?t|doesn'?t|not (?:work\w*|receiv\w*|good|happy|satisfied|arriv\w*|acceptable))\b/g;
const POSITIVE =
  /\b(thank\w*|great|excellent|love|good|helpful|happy|amazing|perfect|appreciate\w*|satisfied|pleased|wonderful|quick)\b/g;
const NEGATED_POSITIVE =
  /\b(?:not|never|no|isn'?t|wasn'?t|don'?t|didn'?t|hardly)\s+(?:\w+\s+){0,2}(?:great|excellent|good|helpful|happy|satisfied|pleased|perfect|love|appreciate)\b/g;

const REGULATORY =
  /\b(lawyers?|attorney|legal (?:action|notice)|sue|suing|lawsuit|court|ombudsman|regulator\w*|trading standards|consumer (?:court|forum|protection)|gdpr|data (?:breach|leak|protection)|privacy|personal data|identity theft|fraud\w*|unauthori[sz]ed)\b/;
const CRITICAL =
  /\b(fraud\w*|unauthori[sz]ed|stolen|hacked|data (?:breach|leak)|identity theft|injur\w*|unsafe|dangerous|caught fire|electric shock|hospital|allergic)\b/;
const HIGH =
  /\b(urgent\w*|immediately|asap|deducted|charged twice|double charge\w*|locked out|(?:second|third|fourth|fifth) time|(?:three|four|five|several|multiple|many) times|weeks?|no (?:response|reply|one)|still (?:waiting|no|not)|legal|lawyer|court|sue)\b/;
const LOW = /\b(suggest\w*|minor|small|feedback|would be nice|typo|feature request|question|wondering)\b/;

const PLAYBOOK = {
  "Payment Issue": {
    rootCause: "Possible billing error or failed payment that was still captured.",
    action: "Check the transaction in the payment provider and refund any incorrect charge.",
    step: "We are checking the transaction now. If you were charged incorrectly, we will refund it.",
  },
  "Delivery Issue": {
    rootCause: "Possible carrier delay or a shipment that needs tracing.",
    action: "Trace the shipment with the carrier and give the customer a confirmed date.",
    step: "We are tracing your shipment with the carrier and will come back to you with a confirmed date.",
  },
  "Account Access": {
    rootCause: "Possible credential, verification or account-lock problem.",
    action: "Verify the customer's identity, then check the account status and send a reset link.",
    step: "We are checking your account status. Once we have verified it is you, we will restore your access.",
  },
  Technical: {
    rootCause: "Possible software fault or service interruption.",
    action: "Reproduce the problem, collect device details and pass it to engineering.",
    step: "Our technical team is looking into it. Could you tell us which device and app or browser version you are using?",
  },
  "Product Quality": {
    rootCause: "Possible manufacturing, handling or fulfilment fault.",
    action: "Ask for photos and the order number, then offer a replacement or refund.",
    step: "Could you send us your order number and a description of the fault? We will then arrange a replacement or refund.",
  },
  General: {
    rootCause: "Not enough detail to suggest a cause.",
    action: "Read the complaint and ask the customer for any missing details.",
    step: "One of our team is reviewing what you told us and will follow up with next steps.",
  },
};

const count = (text, pattern) => (text.match(pattern) || []).length;

function detectCategory(text) {
  let best = "General";
  let bestScore = 1; // One weak word is not enough to leave General.
  for (const [category, rules] of Object.entries(CATEGORY_RULES)) {
    const score = rules.reduce((sum, [pattern, weight]) => sum + count(text, pattern) * weight, 0);
    if (score > bestScore) {
      best = category;
      bestScore = score;
    }
  }
  return best;
}

function detectSentiment(text) {
  const negated = count(text, NEGATED_POSITIVE);
  const positive = count(text, POSITIVE) - negated;
  const negative = count(text, NEGATIVE) + negated;
  if (negative > positive) return "Negative";
  if (positive > negative) return "Positive";
  return "Neutral";
}

function detectSeverity(text) {
  if (CRITICAL.test(text)) return "Critical";
  if (HIGH.test(text)) return "High";
  if (LOW.test(text)) return "Low";
  return "Medium";
}

function analyzeWithRules(input, knownCategory = null) {
  const text = input.toLowerCase().replace(/[’‘]/g, "'");
  const category = knownCategory || detectCategory(text);
  return {
    category,
    sentiment: detectSentiment(text),
    severity: detectSeverity(text),
    product: "",
    rootCause: PLAYBOOK[category].rootCause,
    regulatoryFlag: REGULATORY.test(text),
    nextBestAction: PLAYBOOK[category].action,
  };
}

function draftWithRules(complaint, tone, companyName) {
  const name = complaint.customer?.name?.trim().split(/\s+/)[0] || "";
  const { step } = PLAYBOOK[complaint.category] || PLAYBOOK.General;
  const ref = complaint.reference;

  if (tone === "concise") {
    return `Hi${name ? ` ${name}` : ""},\n\nThanks for reporting this. ${step}\n\nYour reference is ${ref}.\n\n${companyName} support`;
  }
  if (tone === "formal") {
    return `Dear ${name || "customer"},\n\nThank you for contacting us about "${complaint.subject}". We apologise for the inconvenience this has caused.\n\n${step}\n\nPlease quote reference ${ref} in any further correspondence.\n\nYours sincerely,\n${companyName} support`;
  }
  return `Hi${name ? ` ${name}` : " there"},\n\nThank you for telling us about this, and I'm sorry for the trouble it has caused you.\n\n${step}\n\nYou can reply here at any time. Your reference is ${ref}.\n\nBest wishes,\n${companyName} support`;
}

function summarizeWithRules(complaint) {
  const customerMessages = complaint.history.filter((item) => item.type === "customer").length;
  const replies = complaint.history.filter((item) => item.type === "reply").length;
  const firstSentence = complaint.text.split(/(?<=[.!?])\s/)[0].slice(0, 220);
  return [
    firstSentence,
    `${customerMessages} customer ${customerMessages === 1 ? "message" : "messages"} and ${replies} ${replies === 1 ? "reply" : "replies"} so far.`,
    `Status is ${complaint.status}. Suggested next step: ${complaint.nextBestAction}`,
  ].join(" ");
}

module.exports = { analyzeWithRules, draftWithRules, summarizeWithRules };
