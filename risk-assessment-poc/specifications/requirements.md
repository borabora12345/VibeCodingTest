# Requirements and acceptance criteria

These scenarios cover the required behavior and use the worked example where a concrete catalog or route is needed. Rule references point to [workflow and business rules](workflow-and-rules.md).

## Product workflow

| ID | Rule | Acceptance criteria |
| --- | --- | --- |
| P-01 | BR-P01 | When a member of `business-group-requester` submits Travel Insurance, the product scope's `business-group-manager` receives it. An eligible member's approval records the actor, group, time, and proposal revision and opens classification. A permanent decline closes the proposal without opening classification. |
| P-02 | BR-P02 | When the requester submits the sample Dutch Travel Insurance answers, the system creates one version each of Third-party and Conduct Risk and Data Protection. If the adverse media answer also triggers Third-party and Conduct Risk, the system still creates one instance of that type. |
| P-03 | BR-P02, BR-P03 | When classification produces no assessments and there are no assessments to inherit, the product reaches Ready for Launch. |
| P-04 | BR-P02, BR-P03 | If one assessment is challenged, the others can still be reviewed and approved. Launch remains unavailable while any required assessment in the current family is unapproved. When the last required assessment is approved, the product is Ready for Launch. |
| P-05 | BR-P04 | Dutch Travel Insurance and UK Travel Insurance are separate products. Approval and launch of either product do not change the other's status. |
| P-06 | BR-P05 | When the requester selects Launch for a product in Ready for Launch, the stored product status is Launched and the product workflow ends. |
| P-07 | BR-P04 | The first creation choice is New product or Local variant of a Global product. New product leaves the parent field blank. Local variant lists launched Global parents. Selecting one prefills its product definition, scoping answers, and risk assessment answers. Submission starts a separate local approval workflow with new submission and assessment versions. |
| P-08 | BR-P06 | A manager can view the full product fields and current status of products in their group, from intake through the final outcome. |
| P-09 | BR-P04 | A local variant can inherit Third-party and Conduct Risk and Data Protection answers. If the requester adds critical IT to the prefilled scoping answers, Technology and Operational Risk opens with template defaults. Every child assessment requires local approval. |

## Risk assessment workflow

| ID | Rule | Acceptance criteria |
| --- | --- | --- |
| A-01 | BR-A01, BR-A02 | The assessment shows one row per risk, clustered under owner-group headings. The table shows ID, Name, Description, Applicable?, Inherent risk, Inherent risk rationale, Existing controls and mitigations, and Residual risk in that order. The requester sees the details and response fields without expanding a row. A new TP-13 without inherited answers starts checked and High, and both values are editable. A default-unchecked row shows the system note and can be opted in. |
| A-02 | BR-A02, BR-A10 | When the requester unchecks a default-applicable row, the opt-out rationale appears inline in the Applicable? cell. A blank or whitespace-only reason is highlighted yellow and blocks submission. Entering a valid reason clears the highlight. A row left unchecked by default requires no requester rationale. |
| A-03 | BR-A03 | An applicable row records existing controls and mitigations in a single optional field. The form has no separate field asking how the controls reduce risk. On submission and resubmission, Medium inherent and High residual fail the rating check. With no existing controls or mitigations, High inherent and Medium residual fail, while High inherent and High residual pass. Ratings above Low show in red for both requester and approvers. A valid red-rated response follows the standard approval route. |
| A-04 | BR-A04, BR-A05 | If Compliance challenges TP-01 and TP-02, the requester revises both rows and resubmits the Compliance section to the same group. Compliance reapproves its whole section. Data Protection remains approved. If ORM is still reviewing, the assessment waits until ORM approves before going to the overall approver. |
| A-05 | BR-A06 | With one or more owner sections outstanding, the manager cannot approve the assessment. Once all required sections are approved, the product scope's `business-group-manager` receives the final approval task. |
| A-06 | BR-A07 | When an eligible manager-group member approves the assessment, it becomes Approved and the product evaluates the launch gate. |
| A-07 | BR-R01, BR-R02 | A reviewable Compliance row routes to Compliance in the product's scope, including the child's local scope when answers came from Global. The interface names the next group and shows up to five members. If the scoped group is empty, the interface names it and work stays pending. |
| A-08 | BR-A02, BR-A04 | If the requester opts out of default-applicable TP-01 with a rationale and leaves default-unchecked TP-03 untouched, Compliance must approve the TP-01 opt-out. TP-03 requires no approval. If another section contains only rows left unchecked by default, it does not hold up final approvals. |
| A-09 | BR-A08 | If two of three required sections are approved, the assessment displays 2 of 3 sections approved. For a section challenged and later approved, its history shows the actors and timestamps of submission, challenge, resubmission, and approval. An approval of an older revision cannot approve a newer submission. |
| A-10 | BR-A05, BR-A09 | When the scoped manager checks TP-01 and TP-07 and returns the assessment, the requester revises both rows. Overall-approver feedback appears in a separate column from owner feedback. After resubmission, Compliance and Data Protection reapprove their sections, and ORM remains approved. As soon as both reopened sections are approved, send the assessment back to the manager group. |
| A-11 | BR-A03, BR-A10 | On an editable applicable row, a missing inherent rating, blank or whitespace-only inherent rationale, and missing or invalid residual rating each show a yellow field highlight and a validation message before submission. Each highlight clears as its field becomes valid or no longer applies. Incomplete rows can be saved as a draft. Submission and resubmission are blocked while a required field is invalid. The same rules apply to challenged rows. |

## Shared drafts

| ID | Rule | Acceptance criteria |
| --- | --- | --- |
| D-01 | BR-D01 | An authorized participant can save and reopen a questionnaire draft before submitting it. Two Compliance group members who open the same review stage see the same saved draft. A manager stage or another owner group's review has its own draft. Saving leaves the workflow status unchanged. |
| D-02 | BR-D02 | Global and local forms render the questions, choices, rows, and defaults from the same static JSON. Selecting a launched Global parent prefills the child's answers using the same question and row IDs. Submissions record the template ID and version. |
| D-03 | BR-D03 | When a group member saves changes after another member updated the same draft, warn them and preserve the newer draft. Retrying the same submission or approval produces no duplicate assessment, decision, or workflow advance. |
