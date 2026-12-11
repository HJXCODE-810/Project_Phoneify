# Phoneify GFG Codex demo guide

Use a demo account and synthetic phone/order data. Do not expose real identity documents, customer details, OTPs, or live secrets. Adapt the duration to the contest slot.

## Walkthrough

### 1. Show the buyer’s view

Open Buy and select an available listing. Point out the stock status, condition, price, and optional details the admin entered. State that a missing field means “not provided.” Do not call the listing certified or independently verified unless the workflow proves that.

### 2. Show the seller’s estimate

Open Sell, choose a demo device, answer the condition questions, and show the estimate and its inputs. Explain that the estimate is based on configured rules and that inspection may change the offer.

### 3. Show the inspection and negotiation handoff

Use a synthetic assigned task. Show the executive recording inspection findings. Explain that the backend compares those findings with the original answers and saved pricing rules. Show the customer accepting or countering, followed by the admin’s final approval.

### 4. Explain the path into resale inventory

After trade-in completion, explain the operator steps: ID verification, the documented manual payout timing, refurbishment, and a separate admin action to enter the device into Buy inventory. Do not imply this inventory transfer happens automatically.

### 5. Show the engineering evidence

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
