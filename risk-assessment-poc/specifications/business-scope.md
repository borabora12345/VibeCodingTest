# Business scope

## Objective

Give product managers a way to propose new consumer products, determine which risk assessments are required, and record a product launch once all required assessments are approved.

The POC covers new product creation. Products already in the workflow follow that workflow to its outcome, including assessment challenge cycles. Product changes, reassessment of an existing product, and launch eligibility expiry are outside this scope.

## Participants

| Participant | Responsibility |
| --- | --- |
| `business-group-requester` | Enters product details, answers classification questions, completes assessment rows, responds to challenges, and records launch |
| `business-group-manager` | Can view all product fields and current statuses for products in its scope, approves or permanently declines proposals, and makes the final decision on each risk assessment after owner-group approvals |
| Risk-row owner group | Reviews applicable rows and manual opt-outs, can challenge specific rows, and approves all reviewable rows in its section together |

## Worked example

A requester proposes Travel Insurance for leisure travellers in a local market. A partner offers the product, a third party handles claims, and the product uses sensitive personal data. Under the sample classification rules, this creates Third-party and Conduct Risk and Data Protection assessments after manager approval and classification. They progress independently. Once both are approved, the requester can record the launch.

After Global Travel Insurance launches, a requester can select it when creating a local variant. The variant starts with the parent's product definition, scoping answers, and risk assessment answers. It proceeds through local intake and approvals as a separate product.

See the [example product record](data-model.md#example-product-intake) and the [scoping decision matrix](classification-and-risk-catalog.md#scoping-decision-matrix).
