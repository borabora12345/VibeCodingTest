# Workflow and business rules

## Consumer product workflow

```mermaid
flowchart TD
    S{New product or local variant?}
    S -->|New product| A[Enter product details]
    S -->|Local variant| P[Select launched Global parent and prefill form]
    P --> A
    A --> B[Manager group reviews submitted proposal]
    B -->|Permanently declines| X[Declined]
    B -->|Approves and records evidence| C[Complete scoping questionnaire]
    C --> D{Any assessments required?}
    D -->|Yes| E[Run assessments independently]
    E --> F{All required assessments approved?}
    F -->|Yes| G[Ready for launch]
    D -->|No| G
    G -->|Requester records launch| H[Launched]
```

| Rule | Business behavior |
| --- | --- |
| BR-P01 | A member of `business-group-requester` submits the new proposal to `business-group-manager` in the product's scope. Approval unlocks classification and is saved as product approval evidence. A permanent decline ends the proposal workflow. |
| BR-P02 | The scoping questionnaire renders the questions and categorical answer options from its template. When a product enters the assessment stage, evaluate the template's rules and create one version of each required assessment type. The assessments run independently through review and final approval. |
| BR-P03 | The product becomes Ready for Launch when every required assessment is approved or when the combined set of required assessments is empty. |
| BR-P04 | Product creation first asks whether this is a new product or a local variant of a Global product. For a new product, the Global parent field stays blank. For a local variant, the requester selects a Launched Global parent. Copy the full product definition and the submitted scoping and risk assessment answers into the child's form data. The child has its own identity, local market, requester, workflow status, and approvals. The requester reviews the prefilled data and submits it through normal local intake, scoping, and risk approvals. Local scoping can trigger additional assessment types. |
| BR-P05 | When the requester selects Launch for a product that is Ready for Launch, the system stores Launched as the product status and ends the product workflow. |
| BR-P06 | A member of `business-group-manager` can view all product fields and current statuses for products in their business group's scope throughout the workflow. |

The POC covers new products and has no product-change or launch-expiry workflow. Local child creation is a new-product workflow.

## Individual risk assessment workflow

```mermaid
flowchart TD
    A[Open assessment with catalog rows and default selections] --> B[Requester completes and submits form]
    B --> C[Required row-owner groups review independently]
    C --> D{Owner group decision}
    D -->|Challenge selected rows| E[Requester revises the challenged rows and resubmits affected sections]
    E -->|Affected sections only| C
    D -->|Approve section| F{All required sections approved?}
    F -->|Yes| G[Send to the product scope's business-group-manager]
    G -->|Manager challenges selected rows| E
    G -->|Manager approves| H[Assessment approved]
    H --> I[Update product launch readiness]
```

| Rule | Business behavior |
| --- | --- |
| BR-A01 | The assessment presents all risk rows in a table grouped by row owner. The risk details and response fields are directly visible in each row without expanding it. Each row starts with template defaults for inherent risk and applicability unless populated by an inherited answer. The requester can edit both values and cannot add risks. |
| BR-A02 | A risk outside the default selection starts unchecked with a system note that it does not apply by default. The requester can opt in. If the requester unchecks a default-applicable risk, they must write their own rationale. |
| BR-A03 | Each applicable row requires an inherent rating, an inherent risk rationale, and a residual rating. The requester can describe existing controls and mitigations in one optional field. On submission and resubmission, residual risk must be at or below inherent risk. If no controls or mitigations are entered, the two ratings must be equal. Residual risk above Low is highlighted in red for the requester and approvers as a visual indicator. It has no effect on validation, routing, or approval requirements. |
| BR-A04 | Each owner group independently reviews its applicable rows and all manual opt-outs in its section. Rows left unchecked by default do not require approval. Skip owner-group review for a section with no reviewable rows. |
| BR-A05 | A challenge from a row owner or an overall approver returns the selected rows to the requester for revision. When the requester resubmits, each affected section goes to its regular owner group for a new approval of the whole section. Sections with no challenged rows keep their review status. Once all required sections are approved, send the assessment to the overall approver for review. |
| BR-A06 | Once every required owner section is approved, the assessment goes to the product scope's `business-group-manager` for its single assessment-level approval. |
| BR-A07 | The assessment becomes Approved when an eligible `business-group-manager` member approves it. The resulting product status depends on the outcomes of all assessments in the current family. |
| BR-A08 | Track aggregate assessment status and section progress, such as 2 of 3 sections approved. For each section, record its submission, challenge, resubmission, and approval events with the actor and timestamp. Bind each approval to the exact submitted revision reviewed. |
| BR-A09 | During assessment-level approval, the overall approver can return the assessment by selecting one or more row challenge checkboxes and recording feedback against those rows. Each row displays owner-group feedback and overall-approver feedback in separate columns. Apply the same requester revision and section reapproval flow as for an owner-group challenge. |
| BR-A10 | While the requester edits an assessment, highlight a required field in yellow whenever it is empty or invalid. Clear the yellow highlight as soon as the field contains a valid value or ceases to be required. Show the validation message with the field so the requester can see what to fix. Missing or invalid required values block submission and resubmission. The requester can save an incomplete draft. |

### Risk assessment table

Use owner-group headings to cluster the rows. Display these eight response columns in order.

| Column | Contents |
| --- | --- |
| ID | Risk identifier from the template |
| Name | Risk name from the template |
| Description | Description of the risk from the template |
| Applicable? | Checkbox. Show the default-applicability note where it applies. When the requester unchecks a default-applicable risk, show the required opt-out rationale field inline in this cell. |
| Inherent risk | Editable rating, required for applicable risks |
| Inherent risk rationale | Text, required for applicable risks |
| Existing controls and mitigations | Optional text for applicable risks |
| Residual risk | Editable rating, required for applicable risks |

During challenge review, show the owner-group feedback and overall-approver feedback in their separate columns as required by BR-A09. Use the same row layout for initial completion and challenge rework. In the Residual risk cell, use a yellow field background for an invalid value and red rating text for a selection above Low, so both indicators can appear together.

## Shared drafts

| Rule | Business behavior |
| --- | --- |
| BR-D01 | Authorized participants can save draft work in the scoping and risk assessment questionnaires at their assigned workflow stage, including review and approval stages. A questionnaire stage has one shared draft per assigned group, even when the group has multiple users. A saved draft does not advance the workflow. |
| BR-D02 | Render scoping and assessment forms from the same static repository JSON in this iteration. Keep template IDs and version metadata with submissions for traceability. Global parents and local variants use those same definitions, and inherited answers populate the corresponding question and row IDs. |
| BR-D03 | Warn a participant who tries to save over a newer group draft. Retrying the same submission or approval must preserve the outcome without duplicating assessments, decisions, or workflow advances. |

Permanent decline at the assessment level is an [open decision](open-decisions.md).
