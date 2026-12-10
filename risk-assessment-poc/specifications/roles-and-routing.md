# Roles and approval routing

## Group model

A group is identified by its role and scope. Every role below has a group for each supported country and a Global group. Global is its own scope.

| Role | Authority |
| --- | --- |
| `business-group-requester` | Creates and submits products in its scope, completes scoping and risk assessment answers, responds to challenges, and records launch when eligible |
| `business-group-manager` | Reviews and approves or permanently declines product proposals, and performs final risk assessment approval in its scope. Can view all product fields and current statuses for products in that scope's business group |
| NFR | Reviews and approves sections whose template rows are owned by NFR |
| Compliance | Reviews and approves sections whose template rows are owned by Compliance |
| ORM | Reviews and approves sections whose template rows are owned by ORM |
| Data Protection | Reviews and approves sections whose template rows are owned by Data Protection |
| InfoSec | Reviews and approves sections whose template rows are owned by InfoSec |
| ITRisk | Reviews and approves sections whose template rows are owned by ITRisk |

## Routing rules

| Layer | Routing input | Decision scope |
| --- | --- | --- |
| Product intake | `business-group-manager` in the product's country or Global scope | Approves or declines the submitted product proposal |
| Assessment row review | Row owner function from the assessment template and the product's country or Global scope | Owner group approves all reviewable rows in its section together or challenges selected rows |
| Assessment-level approval | `business-group-manager` in the product's country or Global scope | Approves the whole assessment once all required owner sections are approved. Receives the assessment again once all reopened sections are reapproved after a challenge. |

The template determines which row-owner groups participate. For a local variant, use the child's country throughout its approval workflow. A local assignment requires the corresponding local group even when the Global group exists. The assigned group stays fixed through a challenge and resubmission.

| Rule | Business behavior |
| --- | --- |
| BR-R01 | Resolve intake and final assessment approval to the product scope's `business-group-manager`. Resolve each reviewable assessment section to its template owner function in that same scope. |
| BR-R02 | On successful group routing, show the group name and up to five of its members for the next workflow stage. If the assigned group has no members, show a message naming it. The work remains pending until it can be routed. |

See the [open decisions](open-decisions.md) for assignment recovery.
