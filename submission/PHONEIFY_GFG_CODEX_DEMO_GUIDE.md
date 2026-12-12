# Phoneify GFG Codex demo guide

Use a demo account and synthetic phone/order data. Do not expose real identity documents, customer details, OTPs, or live secrets. Adapt the duration to the contest slot.

The source includes a public [synthetic project storyboard](https://phoneify.vercel.app/project-demo) at `/project-demo` and a homepage link labeled **Explain the phone lifecycle**. The hosted page is reachable. It uses synthetic states and editable assumption values, makes no API calls, and does not demonstrate a completed live transaction. Use it to explain the intended lifecycle, then show real product screens only when a safe demo environment and synthetic records are available.

The final presentation includes 11 owner-supplied product screenshots across customer, executive, and admin workflows. Contact details are masked; treat captured screen values as UI examples, not evidence of business outcomes.

## Walkthrough

### 1. Follow one synthetic phone through the lifecycle

Use case `PF-DEMO-001` as a story identifier only; it is not a database record or a device serial number. Tell the story in transaction order: seller submits an estimate, an executive records an inspection finding against the saved rules, the seller counters, and the admin approves the agreed amount. Then explain ID verification and the manual 3–5 day payout timing. After refurbishment, the admin explicitly enters the unit into Buy inventory.

Finish on the buyer listing. Call out its admin-entered condition and stock status, then point to fields marked “Not provided.” The demo amounts are illustrative assumptions, not actual Phoneify prices, costs, or outcomes.

### 2. Show the buyer’s view in the actual app when safely available

Open Buy and select an available listing. Point out the stock status, condition, price, and optional details the admin entered. State that a missing field means “not provided.” Do not call the listing certified or independently verified unless the workflow proves that.

### 3. Show the seller’s estimate in the actual app when safely available

Open Sell, choose a demo device, answer the condition questions, and show the estimate and its inputs. Explain that the estimate is based on configured rules and that inspection may change the offer.

### 4. Show the inspection and negotiation handoff in the actual app when safely available

Use a synthetic assigned task. Show the executive recording inspection findings. Explain that the backend compares those findings with the original answers and saved pricing rules. Show the customer accepting or countering, followed by the admin’s final approval.

### 5. Explain the path into resale inventory

After trade-in completion, explain the operator steps: ID verification, the documented manual payout timing, refurbishment, and a separate admin action to enter the device into Buy inventory. Do not imply this inventory transfer happens automatically.

### 6. Show the engineering evidence

Point judges to the public repository, `AGENTS.md`, `CODEX_EVIDENCE_PACK.md`, and the current CI/security workflow runs recorded there. Distinguish mocked workflow tests and provider checks from an end-to-end live transaction.

### Optional: explain the AI/ML proposal

Describe the proposed inspection-delta triage aid as future work, not a shipped feature. The baseline is transparent rule comparison using synthetic examples. A compact structured-data model is only worth testing after consented, de-identified labels exist. It may prioritize human review, but it must not change prices or make approval decisions. Discuss precision, false positives, review time, and human overrides as evaluation measures, not achieved results. Call it product-operations decision support rather than AIOps.

## Claims to keep precise

- Say “the project addresses a hypothesis about listing details and offer clarity,” not that user research proved a result.
- Say “admin-entered listing details,” not “certified” or “verified,” unless a specific verification step is shown.
- Say the seller receives a trade-in estimate and may negotiate after inspection. Do not describe the estimate as a guaranteed final price.
- Describe payout as manual and use the documented 3–5 day timing after final approval and ID verification.
- Describe resale intake as a separate post-refurbishment admin action.
- If a live step cannot be demonstrated safely, show a prepared synthetic example or explain the current boundary without presenting it as a completed live test.

## Likely questions

**Is Phoneify a peer-to-peer marketplace?** The current workflow is operator-managed: the operator handles inventory, inspection, negotiation, approval, refurbishment, and resale intake.

**How does Phoneify earn revenue?** The codebase does not establish a verified revenue model. A resale-margin model is a hypothesis; validate it with unit-level acquisition, refurbishment, logistics, and support costs.

**Why is the offer fair if inspection changes it?** The workflow saves the pricing rules used for the estimate, records inspection findings, supports negotiation, and requires final admin approval. The demo should show those steps rather than promise that the initial estimate never changes.

**Does the project prove increased trust or conversion?** No outcome data is recorded. Present those as goals to measure, not achieved results.

**Why not add an SLM or call it AIOps?** The current decision inputs are structured condition and pricing fields, so transparent rules are the right baseline. A small classifier might later prioritize unusual cases after enough reviewed labels exist. A language model adds little without a grounded text task, and AIOps describes IT operations rather than this inspection workflow.
