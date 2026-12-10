# Conceptual data model

This model describes business records and relationships. Field lists, requiredness, and identifiers are proposals for the POC.

## Example product intake

| Field | Type | Travel Insurance example | Proposed intake rule |
| --- | --- | --- | --- |
| Product name | Short text | Travel Insurance | Required |
| Product purpose | Text | Cover eligible emergency medical expenses and trip cancellations for leisure travellers | Required |
| Product category | Single choice | Insurance | Required |
| Client group | Choice or list | Adult leisure travellers | Required |
| Product summary | Text | Single-trip consumer policy with partner-provided cover and outsourced claims handling | Required |
| Owning business group | Scoped group reference | `business-group-requester`, Netherlands | Set from the product scope |
| Product market | Single country or Global scope | Netherlands | Defaults to the country of the requester's business group. Global is a distinct scope. |
| Creation type | Single choice | Local variant of a Global product | First choice at creation. Options are New product and Local variant of a Global product. |
| Global parent | Product reference | Global Travel Insurance | Required for a local variant and selectable only from Launched Global products. Blank for New product. |
| Planned launch date | Date | 1 June 2027 | Optional |
| Requester | User reference | Example product manager | Set from the submitting user |
| Product status | Status | Pending Manager Approval | Set by the workflow |

The product's stored market determines country-specific approval routing. The requester's business group supplies the default market.

## Records and relationships

| Record | Business information | Relationship |
| --- | --- | --- |
| Product | Product reference, intake details, requester, business group, market or Global scope, optional Global parent, current status | A Global product can have local children. Each product has its own proposal decision, classification, assessments, and launch status. |
| Product submission | Submitted intake details, requester and business group, submission time, approval evidence | Belongs to one product. The product decision records the acting manager-group member, group, outcome, timestamp, and exact submitted proposal revision. |
| Global inheritance snapshot | Parent product and submitted revision references, complete product definition, submitted scoping answers, submitted risk assessment answers and their source versions | Captured when a launched Global parent is selected for a local variant. Supplies prefill data while the child keeps independent submissions, approvals, and status. |
| Questionnaire template | Stable template and question or row identifiers, version, Global scope, answer categories, and applicable scoping rules or risk-row definitions | The repository JSON is the source for rendering the scoping form and each assessment type. |
| Classification submission | Scoping template version, question identifiers, categorical answers, submission time, resulting set of required assessment types | Belongs to one product submission. A child has its own local submission. |
| Assessment family | The required assessments for a classification submission | One family per submitted classification, including an empty family when zero assessments apply. This is a business grouping and may be represented by the classification itself. |
| Assessment type | Catalog identifier, form name, risk rows | Each type defines a form that can be triggered by classification. The product scope determines the final manager group. |
| Risk assessment | Assessment type, form template version, assessment version, requester, current status, section completion counts, source parent assessment version where applicable | Belongs to one family's product. Inherited answers come from the launched Global parent. A child has its own assessment versions, review history, and approval decisions. Proposed maximum of one instance per assessment type for a product's classification. |
| Risk row definition | Risk identifier, name, description, owner function, default inherent risk level, default applicability | Belongs to a versioned assessment form. The defaults initialize editable response fields. |
| Risk row response | Default applicability, selected applicability, opt-out rationale, inherent rating and rationale, existing controls and mitigations, residual rating, parent answer source where applicable | One response per catalog row in an assessment. Inherited answers are prefill data in the child's own assessment. |
| Owner-group section and review events | Owner function, resolved group, section status, row-specific challenges, submission and resubmission events, approval and decision maker | One review track per owner section in an assessment. Keep each event timestamp in sequence. |
| Row challenge | Selected row, origin (owner group or assessment-level approver), author, feedback, and timestamp | Belongs to an assessment and identifies the affected owner section. Owner and final-approver feedback are displayed separately. |
| Manager decision | Scoped `business-group-manager`, decision, decision maker, decision time, reviewed submission revision | Attached to the product submission for proposal approval or to the risk assessment for final approval. |
| Shared questionnaire draft | Work item, assigned group, stage, draft content, draft revision | At most one draft for the same questionnaire work item and group at a given stage. Compare the saved revision before accepting concurrent edits. |
| User and group membership | User identity and group memberships | A user can belong to multiple groups. A group is identified by its role and country or Global scope. |

The model retains the proposal approval evidence and the assessment versions that support launch. It records section events separately from the assessment's overall progress. History visibility and retention remain open.
